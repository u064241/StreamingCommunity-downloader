/* StreamingCommunity Web Panel — page-downloads.js */
//
// The downloads page, and the SSE stream that feeds it. The phase
// vocabulary lives here because this is the only place that renders it;
// tests/test_assets.py checks the tables against what the server emits,
// wherever they are.

// ── Global SSE stream ──────────────────────────────────────────────────────────

// The sidebar label follows the stream state, so a language switch must
// re-render the current state, not the static default from the template.
let _streamState = 'connecting';
const _STREAM_LABEL_KEYS = {connecting: 'ui.stream.connecting', live: null, reconnecting: 'dynamic.ui0'};

function _setStreamLabel(state) {
  _streamState = state;
  const label = document.getElementById('stream-label');
  if (!label) return;
  const key = _STREAM_LABEL_KEYS[state];
  label.textContent = key ? window.t(key) : 'Live';
}

window.addEventListener('sc:language-changed', () => {
  if (document.getElementById('page-downloads')) renderAllJobCards();
  _setStreamLabel(_streamState);
});

function connectGlobalStream() {
  const es = new EventSource('/api/progress/stream');

  es.onopen = () => {
    _setStreamLabel('live');
    document.querySelector('.stream-dot').style.background='#2fb344';
  };

  es.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    switch (msg.type) {
      case 'snapshot':
        _jobs.clear();
        msg.jobs.forEach(j => _jobs.set(j.job_id, j));
        renderAllJobCards();
        updateActiveBadge();
        break;
      case 'job_created':
        _jobs.set(msg.job.job_id, msg.job);
        addJobCard(msg.job);
        updateActiveBadge();
        break;
      case 'job_retrying':
        // Same job, failed once more and waiting for its next try: the card
        // stays in "in corso" and says when that is and why.
        _jobs.set(msg.job.job_id, msg.job);
        delete _jobPhases[msg.job.job_id];
        renderAllJobCards();
        updateActiveBadge();
        break;
      case 'job_status':
        resyncIfUnknownJob(msg.job_id);
        if (_jobs.has(msg.job_id)) {
          const job = _jobs.get(msg.job_id);
          job.status = msg.status;
          if (msg.status === 'running' || msg.status === 'paused') { job.retry_at = null; job.queue_seq = null; }
          // Paused midway: it starts over on resume, so what it was doing is no longer so.
          if (msg.status === 'paused') { delete _jobPhases[msg.job_id]; job.progress = null; }
          // A job starting moves every waiting one up a place, and moves itself
          // from "In attesa" to "In corso": the whole list, not one card.
          renderAllJobCards();
          updateActiveBadge();
        }
        break;
      case 'job_queued':
        // Joined the line for a slot: first time, or back from a retry wait.
        // The ticket orders the waiting list and numbers it.
        resyncIfUnknownJob(msg.job_id);
        if (_jobs.has(msg.job_id)) {
          const job = _jobs.get(msg.job_id);
          job.status = 'queued';
          job.queue_seq = msg.queue_seq;
          job.retry_at = null;
          renderAllJobCards();
          updateActiveBadge();
        }
        break;
      case 'progress':
        resyncIfUnknownJob(msg.job_id);
        handleProgressEvent(msg);
        break;
      case 'engine':
        handleEngineEvent(msg.job_id, msg.engine);
        break;
      case 'status':
        resyncIfUnknownJob(msg.job_id);
        handlePhaseEvent(msg.job_id, msg.phase);
        break;
      case 'done':
        handleDoneEvent(msg.job_id, msg.output_path);
        break;
      case 'error':
        handleErrorEvent(msg.job_id, msg.message);
        break;
      case 'job_dismissed':
        _jobs.delete(msg.job_id);
        renderAllJobCards();
        updateActiveBadge();
        break;
      case 'domain_candidate':
        loadDomainCandidate();
        break;
      case 'domain_changed':
        loadDomainStatus();
        break;
      case 'notification':
        // A bare signal: the payload lives behind /api/notifications, which is
        // scoped to the caller, so a shared stream leaks nothing.
        refreshNotifications();
        refreshQueueBadge();
        if (can('MANAGE_REQUESTS') &&
            document.getElementById('page-requests').style.display !== 'none') {
          loadRequestQueue();
        }
        break;
    }
  };

  es.onerror = () => {
    es.close();
    _setStreamLabel('reconnecting');
    document.querySelector('.stream-dot').style.background='#d63939';
    setTimeout(connectGlobalStream, 3000);
  };
}

// The server drops the oldest events of a subscriber that falls behind
// (jobs._fanout), and a job_created can be one of them. The job then streams
// progress the page has no card for — no bar, no MB/s, no ETA — until a
// reload. An event naming an unknown job re-reads the list once, quietly.
// Each id gets one try, so a late frame of a dismissed job cannot loop.
const _resyncTried = new Set();
let _resyncPending = null;

function resyncIfUnknownJob(jobId) {
  if (!jobId || _jobs.has(jobId) || _resyncTried.has(jobId)) return _resyncPending;
  _resyncTried.add(jobId);
  if (_resyncPending) return _resyncPending;
  _resyncPending = (async () => {
    try {
      const jobs = await api.get('/api/jobs');
      _jobs.clear();
      jobs.forEach(j => _jobs.set(j.job_id, j));
      renderAllJobCards();
      updateActiveBadge();
    } catch (_) {
      // The next snapshot (reconnect) or the refresh button repairs the list.
    } finally {
      _resyncPending = null;
    }
  })();
  return _resyncPending;
}

// ── Job cards ──────────────────────────────────────────────────────────────────

// Every phase app/jobs.py::_compute_phases can emit needs an entry in all four
// of these. "video" had none, so the moment a card was rebuilt - switching page
// and back - the running job fell through to the grey fallback and lost its
// colour, its border and its label. tests/test_assets.py now checks the set.
const PHASE_LABELS = {
  scheduled:'dynamic.ui1', queued:'dynamic.ui2', paused:'dynamic.ui3', running:'dynamic.ui4',
  video:'ui.phase.video', joining:'ui.phase.join', converting:'dynamic.ui6',
  audio:'ui.phase.audio', merging:'ui.phase.merge', done:'dynamic.ui8', error:'dynamic.ui9', cancelled:'dynamic.ui10',
};
const PHASE_BADGE = {
  scheduled:'bg-yellow-lt', queued:'bg-secondary-lt', paused:'bg-orange-lt', running:'bg-blue-lt',
  video:'bg-blue-lt', joining:'bg-yellow-lt', converting:'bg-purple-lt',
  audio:'bg-teal-lt', merging:'bg-purple-lt', done:'bg-success-lt',
  error:'bg-danger-lt', cancelled:'bg-secondary-lt',
};
const PHASE_BAR = {
  converting:'bg-purple', running:'bg-blue', video:'bg-blue', joining:'phase-bar-joining bg-warning',
  audio:'phase-bar-audio bg-teal', merging:'phase-bar-merging bg-purple',
  done:'phase-bar-done bg-success', error:'phase-bar-error bg-danger',
};
const PHASE_BORDER_MAP = {
  scheduled:'var(--yellow)', queued:'var(--text-dim)', paused:'var(--orange)', running:'var(--blue)',
  converting:'var(--purple)', video:'var(--blue)', joining:'var(--yellow)',
  audio:'var(--teal)', merging:'var(--purple)', done:'var(--green)',
  error:'var(--danger)', cancelled:'var(--text-dim)',
};

// Short by design: these are cells on a rail, not sentences. All audio tracks
// are one phase, "audio", whatever languages they are in.
// The step a phase belongs to: every audio_<lang> phase is the "audio" step.
function _stepOf(phase) {
  return phase && phase.startsWith('audio_') ? 'audio' : phase;
}

function _stepLabel(phase) {
  const map = { get converting() { return window.t("dynamic.ui6"); }, video:'Video', joining:'Join', merging:'Merge', get done() { return window.t("dynamic.ui11"); }, audio:'Audio' };
  if (map[phase]) return map[phase];
  return phase;
}

function _buildStepsHtml(jobId, phases, currentPhase, status) {
  if (!phases || phases.length < 2) return '';
  let activeIdx;
  if (status === 'done') {
    activeIdx = phases.length;
  } else if (status === 'queued' || status === 'paused' || status === 'scheduled') {
    activeIdx = -1;
  } else {
    const lookup = _stepOf(currentPhase) || 'video';
    activeIdx = phases.indexOf(lookup);
    if (activeIdx < 0) activeIdx = phases.indexOf('video') >= 0 ? 0 : -1;
  }
  const items = phases.map((p, i) => {
    let cls = 'jp';
    if (activeIdx === phases.length || i < activeIdx) cls += ' complete';
    else if (i === activeIdx) cls += ' active';
    // A phase name can carry a language code read off the source's playlist.
    return `<span class="${cls}" data-phase="${escapeHtml(p)}">${escapeHtml(_stepLabel(p))}</span>`;
  }).join('');
  return `<div class="job-phases" id="job-steps-${jobId}">${items}</div>`;
}

function _updateSteps(jobId, phase) {
  const job = _jobs.get(jobId);
  if (!job || !job.phases || job.phases.length < 2) return;
  const container = document.getElementById(`job-steps-${jobId}`);
  if (!container) return;
  const phases = job.phases;
  const isDone = job.status === 'done';
  const activeIdx = isDone ? phases.length : phases.indexOf(_stepOf(phase) || 'video');
  if (activeIdx < 0) return;
  container.querySelectorAll('.jp').forEach((el, i) => {
    el.className = 'jp';
    if (activeIdx === phases.length || i < activeIdx) el.className += ' complete';
    else if (i === activeIdx) el.className += ' active';
  });
}

function _phaseLabel(phase) {
  if (!phase) return '';
  if (PHASE_LABELS[phase]) return window.t(PHASE_LABELS[phase]);
  if (phase.startsWith('audio_')) return window.t(PHASE_LABELS.audio);
  return phase;
}
function _phaseBadge(phase) {
  if (PHASE_BADGE[phase]) return PHASE_BADGE[phase];
  if (phase && phase.startsWith('audio_')) return 'bg-teal-lt';
  return 'bg-secondary-lt';
}
function _phaseBar(phase) {
  if (PHASE_BAR[phase]) return PHASE_BAR[phase];
  if (phase && phase.startsWith('audio_')) return 'phase-bar-audio bg-teal';
  return 'bg-secondary';
}
function _phaseBorder(phase) {
  if (PHASE_BORDER_MAP[phase]) return PHASE_BORDER_MAP[phase];
  if (phase && phase.startsWith('audio_')) return 'var(--teal)';
  return 'transparent';
}

// The line under the progress bar, built in one place.
//
// It used to be composed twice - once when the card was drawn and again on
// every progress frame - and the two disagreed: the rebuild showed the size,
// the live update replaced it with a percentage. So the size appeared for a
// moment and then vanished for the rest of the download.
//
// The total is extrapolated from the segments already fetched, so it wears a
// tilde for as long as it is a guess; below the server's sample threshold it
// is null and only what has actually arrived is claimed.
function _jobInfoText(progress, status) {
  if (!progress) return '';
  const active = status === 'running';
  if (active && progress.phase === 'converting') {
    return [progress.encoder || window.t('ui.dl.conversionWaiting'), `${progress.pct || 0}%`, progress.eta ? fmtEta(progress.eta) : ''].filter(Boolean).join(' · ');
  }
  const done = progress.bytes_done || 0;
  const expected = progress.bytes_total;
  // The bottom line names the audio track being fetched: "Audio ITA · …".
  const track = active && progress.phase && progress.phase.startsWith('audio_')
    ? `${window.t(PHASE_LABELS.audio)} ${progress.phase.slice(6).toUpperCase()}` : '';

  let size = '';
  if (done > 0) {
    size = (status === 'done' || !expected)
      ? formatSize(done)
      : window.t('ui.dl.sizeOf', {done: formatSize(done), total: formatSize(expected)});
  }
  const speed = active
    ? (progress.bytes_speed > 0 ? formatSize(progress.bytes_speed) + '/s'
       : (progress.speed > 0 ? `${progress.speed} seg/s` : ''))
    : '';
  const eta = active && progress.eta ? fmtEta(progress.eta) : '';
  const pct = active && progress.pct ? `${progress.pct}%` : '';

  return [track, size, speed, eta, pct].filter(Boolean).join(' · ');
}

// Built in one place because the card renders them twice: once when it is
// drawn and again whenever its status changes under it.
function _fireBtnHtml(jobId) {
  return `<button class="btn btn-sm btn-outline-success ms-1" data-action="jobs:fire"
                  data-job="${jobId}" title="${window.t('dynamic.extra50')}"><i class="ti ti-player-play"></i></button>`;
}
function _stopBtnHtml(jobId) {
  return `<button class="btn btn-sm btn-outline-danger ms-1" data-action="jobs:cancel"
                  data-job="${jobId}" title="${window.t('dynamic.extra51')}"><i class="ti ti-player-stop"></i><span class="d-none d-md-inline ms-1">${window.t('dynamic.ui93')}</span></button>`;
}

// A failed job stays until someone decides about it: run it again, or let it go.
// "Rimuovi completati" deliberately leaves it alone — it is the only record of
// what still has to be downloaded.
//
// Plain text, like every other *Text helper here: j.error is whatever the
// source or FFmpeg said. _buildJobCard escapes it where it goes into markup.
function _retryText(j) {
  const at = new Date(j.retry_at).toLocaleTimeString('it-IT', {hour:'2-digit', minute:'2-digit'});
  return window.t('ui.dl.retryAt', {retries: j.retries, max: j.max_retries, at, error: j.error || window.t('ui.dl.errorLower')});
}

// Where a waiting job stands in the line for a download slot. The server
// grants slots strictly in ticket order (app/jobs.py, DownloadSlots), so the
// number is a promise it keeps. A job between retries holds no ticket: it is
// not in the line yet, and _retryText says when it rejoins.
function _queuePosition(j) {
  if (j.queue_seq == null) return null;
  let ahead = 0;
  _jobs.forEach(o => {
    if (o.status === 'queued' && o.queue_seq != null && o.queue_seq < j.queue_seq) ahead += 1;
  });
  return ahead + 1;
}

function _waitingText(j) {
  const position = _queuePosition(j);
  if (position == null) return window.t("dynamic.extra49");
  return position === 1 ? window.t('ui.dl.nextUp') : window.t('ui.dl.queuePosition', {position});
}

function _failedBtnsHtml(jobId) {
  const retry = can('DOWNLOAD')
    ? `<button class="btn btn-sm btn-outline-primary ms-1" data-action="jobs:retry"
               data-job="${jobId}" title="${window.t('dynamic.ui97')}"><i class="ti ti-reload"></i></button>`
    : '';
  return retry + `<button class="btn btn-sm btn-outline-secondary ms-1" data-action="jobs:dismiss"
                  data-job="${jobId}" title="${window.t('dynamic.hint13')}"><i class="ti ti-x"></i></button>`;
}

function _buildJobCard(j) {
  const phase = j.status === 'running' ? (_jobPhases[j.job_id] || j.progress?.phase || 'running') : j.status;
  const isActive = _isUnfinished(j);
  const isMovie = j.type==='film';
  const isAnimeJob = j.type==='anime';
  const pct = j.progress?.pct||0;
  const barClass = _phaseBar(phase);
  const animated = isActive && j.status==='running' ? ' progress-bar-striped progress-bar-animated' : '';
  const barWidth = (j.status==='queued' || j.status==='paused') ? 0 : (j.status==='done' ? 100 : pct);
  const badgeClass = _phaseBadge(phase);
  const label = _phaseLabel(phase);
  const borderColor = _phaseBorder(phase);


  const infoStr = j.retry_at ? _retryText(j)
    : (j.status === 'queued' ? _waitingText(j)
      : (j.status === 'paused' ? _pausedText(j) : _jobInfoText(j.progress, j.status)));
  const infoTitle = (j.progress?.bytes_total && j.status !== 'done')
    ? ` title="${escapeHtml(window.t('ui.dl.sizeEstimated'))}"`
    : '';

  const fireBtn = j.status === 'scheduled' ? _fireBtnHtml(j.job_id) : '';
  const stopBtn = isActive ? _jobPauseBtnHtml(j) + _stopBtnHtml(j.job_id)
    : (j.status === 'error' ? _failedBtnsHtml(j.job_id) : '');

  const rawTs = j.scheduled_at || j.created_at;
  const dateStr = rawTs
    ? new Date(/[Z+]/.test(rawTs)?rawTs:rawTs+'Z').toLocaleString('it-IT',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'})
    : '';
  const dateLabel = j.scheduled_at ? `⏰ ${dateStr}` : dateStr;

  const stepsHtml = _buildStepsHtml(j.job_id, j.phases, phase, j.status);
  // A fixed attribute string, not job data: the engine name itself is escaped below.
  const engineHidden = j.progress?.engine ? '' : ' hidden';
  return `<div class="card mb-2 job-card${j.status==='done'?' is-done':''}${j.status==='error'?' is-error':''}" id="job-card-${j.job_id}" style="border-left:3px solid ${borderColor} !important">
    <div class="card-body py-2 px-3">
      <div class="d-flex align-items-center gap-2">
        <span class="badge ${isMovie?'bg-blue-lt':isAnimeJob?'bg-purple-lt':'bg-green-lt'} flex-shrink-0">${isMovie?window.t('ui.lib.type.film'):isAnimeJob?'Anime':'TV'}</span>
        <span class="fw-medium text-truncate flex-1" style="min-width:0" title="${escapeHtml(j.title)}">${escapeHtml(j.title)}</span>
        <span class="badge ${badgeClass} flex-shrink-0" id="job-badge-${j.job_id}">${escapeHtml(label)}</span>
        <span class="badge bg-secondary-lt flex-shrink-0" id="job-engine-${j.job_id}" title="${escapeHtml(window.t('ui.dl.engine'))}"${engineHidden}>${escapeHtml(_engineLabel(j.progress?.engine))}</span>
        <span id="job-fire-${j.job_id}">${fireBtn}</span>
        ${stopBtn ? `<span id="job-stop-${j.job_id}">${stopBtn}</span>` : `<span id="job-stop-${j.job_id}"></span>`}
      </div>
      ${stepsHtml}
      <div class="progress my-1" style="height:5px">
        <div class="progress-bar ${barClass}${animated} job-progress-bar" id="job-bar-${j.job_id}" style="width:${barWidth}%"></div>
      </div>
      <div class="d-flex justify-content-between align-items-center">
        <small class="text-muted" id="job-info-${j.job_id}"${infoTitle}>${escapeHtml(infoStr) || (j.status==='error' ? escapeHtml(j.error||window.t("dynamic.ui9")) : (j.status==='done'?window.t("dynamic.ui8"):''))}</small>
        <small class="text-muted">${dateLabel}</small>
      </div>
    </div>
  </div>`;
}

// ── The list: filter, then group ─────────────────────────────────────────────
//
// A season download submits one job per episode. Twenty-four identical-looking
// cards, one per episode, is the state the page spent most of its time in, and
// nothing in it said they were one thing the user had asked for. batch_label is
// composed by the server at submit time and carried on every job in the batch,
// which is what makes a heading possible at all: ``title`` is already a
// composed string ("Nome Serie S02E05") and reparsing a heading back out of it
// misreads the first title that contains something like S01 itself.

let _dlFilter = 'all';
const _dlCollapsed = new Set();   // batch_id of the groups the user folded away

// "In corso" is what holds a download slot right now; "In attesa" is what is
// lined up for one (#26). They used to share one bucket, so twenty episodes
// queued behind a limit of three read as twenty downloads in progress.
const DL_BUCKETS = ['running', 'waiting', 'scheduled', 'done', 'error'];

function _jobBucket(j) {
  if (j.status === 'running') return 'running';
  if (j.status === 'queued' || j.status === 'paused') return 'waiting';
  if (j.status === 'scheduled') return 'scheduled';
  if (j.status === 'done') return 'done';
  if (j.status === 'error') return 'error';
  return 'other';   // cancelled
}

function _isUnfinished(j) {
  return j.status === 'running' || j.status === 'queued' || j.status === 'paused'
    || j.status === 'scheduled';
}

// The order a list reads in: what is downloading, then the line in the order
// it will start, then what is scheduled, then the rest, newest first.
const _BUCKET_RANK = {running: 0, waiting: 1, scheduled: 2};

function _jobOrder(a, b) {
  const ra = _BUCKET_RANK[_jobBucket(a)] ?? 3, rb = _BUCKET_RANK[_jobBucket(b)] ?? 3;
  if (ra !== rb) return ra - rb;
  if (ra === 1) {
    const sa = a.queue_seq ?? Infinity, sb = b.queue_seq ?? Infinity;
    if (sa !== sb) return sa - sb;
    return new Date(a.created_at) - new Date(b.created_at);
  }
  if (ra === 2) return new Date(a.scheduled_at) - new Date(b.scheduled_at);
  return new Date(b.created_at) - new Date(a.created_at);
}

function setDlFilter(filter) {
  _dlFilter = filter;
  setActivePill('dl-filters', filter);
  syncHash();
  renderAllJobCards();
}

function _dlSorted(jobs) {
  return jobs.sort(_jobOrder);
}

function _bucketCounts(jobs) {
  const counts = {running: 0, waiting: 0, scheduled: 0, done: 0, error: 0, other: 0};
  jobs.forEach(j => { counts[_jobBucket(j)] += 1; });
  return counts;
}

function renderDlStats() {
  const el = document.getElementById('dl-stats');
  if (!el) return;
  const counts = _bucketCounts([..._jobs.values()]);
  const chips = [
    ['running', window.t("dynamic.ui4"), 'pg-stat-live'],
    ['waiting', window.t("dynamic.ui2"), 'pg-stat-wait'],
    // Only when there is one: most panels never schedule anything.
    ...(counts.scheduled ? [['scheduled', window.t("downloads.scheduled"), 'pg-stat-sched']] : []),
    ['done', window.t("downloads.completed"), 'pg-stat-ok'],
    ['error', window.t("downloads.errors"), 'pg-stat-error'],
  ];
  el.innerHTML = chips.map(([key, label, cls]) =>
    `<span class="pg-stat ${counts[key] ? cls : 'pg-stat-zero'}">
       <b>${counts[key]}</b><span>${label}</span>
     </span>`).join('');
  const retryAll = document.getElementById('dl-retry-btn');
  if (retryAll) retryAll.style.display = counts.error && can('DOWNLOAD') ? '' : 'none';
}

// One group heading for a batch, with what the batch is doing as a whole —
// counted over every job in it, not over the ones the current filter lets
// through. Collapsed groups still report it, which is the point of collapsing
// them. When a filter hides some of the batch the count says so ("1 di 24"),
// because a heading reading 24 above a single card is a heading that lies.
function _buildJobGroup(batchId, label, jobs) {
  const all = [..._jobs.values()].filter(j => j.batch_id === batchId);
  const counts = _bucketCounts(all);
  const paused = all.filter(j => j.status === 'paused').length;
  const count = jobs.length === all.length
    ? String(all.length) : window.t('ui.dl.countOf', {shown: jobs.length, total: all.length});
  const collapsed = _dlCollapsed.has(batchId);
  const summary = [
    counts.running ? `<span class="jg-n jg-live">${window.t('ui.dl.nRunning', {count: counts.running})}</span>` : '',
    counts.waiting > paused ? `<span class="jg-n jg-wait">${window.t('ui.dl.nWaiting', {count: counts.waiting - paused})}</span>` : '',
    paused ? `<span class="jg-n jg-paused">${window.t('ui.dl.nPaused', {count: paused})}</span>` : '',
    counts.scheduled ? `<span class="jg-n jg-sched">${window.t('ui.dl.nScheduled', {count: counts.scheduled})}</span>` : '',
    counts.done ? `<span class="jg-n jg-ok">${window.t('ui.dl.nDone', {count: counts.done})}</span>` : '',
    counts.error ? `<span class="jg-n jg-err">${window.t('ui.dl.nFailed', {count: counts.error})}</span>` : '',
  ].filter(Boolean).join('');
  const body = collapsed ? '' : jobs.map(_buildJobCard).join('');
  return `<div class="job-group${collapsed ? ' is-collapsed' : ''}">
    <div class="job-group-headrow">
      <button class="job-group-head" data-action="jobs:toggleGroup" data-batch="${escapeHtml(batchId)}"
              aria-expanded="${collapsed ? 'false' : 'true'}">
        <i class="ti ti-chevron-down jg-chev"></i>
        <span class="jg-title">${escapeHtml(label)}</span>
        <span class="jg-count">${count}</span>
        <span class="jg-summary">${summary}</span>
      </button>
      ${_groupPauseBtnHtml(batchId, all)}${_groupCancelBtnHtml(batchId, all)}
    </div>
    <div class="job-group-body">${body}</div>
  </div>`;
}

// Pausing a batch holds back what has not started; what is downloading finishes
// (#43). With nothing in line - a film, the last episodes of a season - it
// stops the downloads in progress instead, which start again on resume. The
// server decides the same way (app/jobs.py, _hold).
// A film is a batch of one, but it is paused on its own card as well.
const _pausedText = j => window.t(j.batch_id && j.type !== 'film' ? 'dynamic.hint1' : 'ui.dl.pausedSingle');

// Not while it converts: the file is already in the library by then.
function _canPauseRunning(j) {
  return j.status === 'running' && (_jobPhases[j.job_id] || j.progress?.phase) !== 'converting';
}

// A download in a group is paused from the group's heading; a film, a group of
// one, also from its own card.
function _jobPauseBtnHtml(j) {
  if (j.batch_id && j.type !== 'film') return '';
  if (j.status === 'paused') return `<button class="btn btn-sm btn-outline-primary ms-1" data-action="jobs:resume"
      data-job="${j.job_id}" title="${window.t('dynamic.extra53')}"><i class="ti ti-player-play"></i></button>`;
  if (j.status !== 'queued' && !_canPauseRunning(j)) return '';
  return `<button class="btn btn-sm btn-outline-secondary ms-1" data-action="jobs:pause"
      data-job="${j.job_id}" title="${window.t('dynamic.hint0')}"><i class="ti ti-player-pause"></i></button>`;
}

function _groupPauseBtnHtml(batchId, all) {
  const waiting = all.some(j => j.status === 'queued');
  const paused = all.some(j => j.status === 'paused');
  const id = escapeHtml(batchId);
  const pauseBtn = waiting || all.some(_canPauseRunning)
    ? `<button class="btn btn-sm btn-ghost-secondary jg-action" data-action="jobs:pauseGroup"
      data-batch="${id}" title="${window.t(waiting ? 'dynamic.hint14' : 'ui.dl.pauseRunningHint')}">
      <i class="ti ti-player-pause"></i><span class="d-none d-sm-inline ms-1">${window.t('dynamic.hint0')}</span></button>`
    : '';
  if (waiting || !paused) return pauseBtn;
  return pauseBtn + `<button class="btn btn-sm btn-ghost-primary jg-action" data-action="jobs:resumeGroup"
      data-batch="${id}" title="${window.t('dynamic.hint15')}">
      <i class="ti ti-player-play"></i><span class="d-none d-sm-inline ms-1">${window.t('dynamic.extra53')}</span></button>`;
}

// A paused group is one somebody stopped to think about, so that is when
// dropping the rest of it is offered: everything not over, the download still
// running included.
function _groupCancelBtnHtml(batchId, all) {
  if (!all.some(j => j.status === 'paused')) return '';
  return `<button class="btn btn-sm btn-ghost-danger jg-action" data-action="jobs:cancelGroup"
      data-batch="${escapeHtml(batchId)}" title="${window.t('dynamic.hint16')}">
      <i class="ti ti-x"></i><span class="d-none d-sm-inline ms-1">${window.t('dynamic.ui93')}</span></button>`;
}

async function pauseJobGroup(batchId) {
  const waiting = [..._jobs.values()].some(j => j.batch_id === batchId && j.status === 'queued');
  // Stopping a download in progress can cost what it has fetched: ask first.
  if (!waiting && !await scConfirm(window.t('ui.dl.confirmPauseRunning'))) return;
  try {
    const r = await api.post(`/api/download/batch/${encodeURIComponent(batchId)}/pause`);
    showToast(waiting ? window.t("downloads.pausedCount", {count: r.paused}) : window.t('ui.dl.pausedRunning'), 'info');
  } catch (e) { showToast(errText(e), 'danger'); }
}

async function pauseJob(jobId) {
  if (_jobs.get(jobId)?.status === 'running' && !await scConfirm(window.t('ui.dl.confirmPauseRunning'))) return;
  try {
    await api.post(`/api/download/${jobId}/pause`);
    showToast(window.t('ui.dl.pausedRunning'), 'info');
  } catch (e) { showToast(errText(e), 'danger'); }
}

async function resumeJob(jobId) {
  try {
    await api.post(`/api/download/${jobId}/resume`);
  } catch (e) { showToast(errText(e), 'danger'); }
}

async function resumeJobGroup(batchId) {
  try {
    const r = await api.post(`/api/download/batch/${encodeURIComponent(batchId)}/resume`);
    showToast(window.t("downloads.resumedCount", {count: r.resumed}), 'success');
  } catch (e) { showToast(errText(e), 'danger'); }
}

// Cancelling a group drops it whole: what is left, and - for whoever may
// delete files - the episodes it already put in the library.
async function cancelJobGroup(batchId) {
  const all = [..._jobs.values()].filter(j => j.batch_id === batchId);
  const left = all.filter(_isUnfinished).length;
  const running = all.some(j => j.status === 'running');
  const done = all.filter(j => j.status === 'done').length;
  const purge = can('MANAGE_FILES');
  let msg = window.t('ui.dl.cancelGroup', {count: left})
    + (running ? ' ' + window.t('ui.dl.cancelGroupRunning') : '');
  if (done) msg += ' ' + window.t(purge ? 'ui.dl.cancelGroupPurge' : 'ui.dl.cancelGroupKeep', {count: done});
  if (!await scConfirm(msg)) return;
  try {
    const r = await api.post(`/api/download/batch/${encodeURIComponent(batchId)}/cancel${purge ? '?delete_files=true' : ''}`);
    showToast(window.t("downloads.cancelledCount", {count: r.cancelled}) + (r.removed ? window.t("downloads.removedCount", {count: r.removed}) : ''), 'info');
  } catch (e) { showToast(errText(e), 'danger'); }
}

function toggleJobGroup(batchId) {
  if (_dlCollapsed.has(batchId)) _dlCollapsed.delete(batchId);
  else _dlCollapsed.add(batchId);
  renderAllJobCards();
}

function renderAllJobCards() {
  const container = document.getElementById('jobs-container');
  const empty = document.getElementById('jobs-empty');
  if (!container) return;
  renderDlStats();

  const visible = [..._jobs.values()].filter(
    j => _dlFilter === 'all' || _jobBucket(j) === _dlFilter);

  if (!visible.length) {
    // Two different emptinesses, and telling them apart is the difference
    // between "nothing is happening" and "your filter hides everything".
    empty.style.display = '';
    empty.querySelector('span:last-child').textContent = _jobs.size
      ? window.t("dynamic.extra16")
      : window.t("dynamic.extra17");
    container.innerHTML = '';
    updateActiveSection();
    return;
  }
  empty.style.display = 'none';

  // Batches keep their jobs together; everything else stays a loose card, in
  // the same list, ordered by the newest thing each entry holds.
  const groups = new Map();
  const loose = [];
  visible.forEach(j => {
    if (!j.batch_id) { loose.push(j); return; }
    if (!groups.has(j.batch_id)) groups.set(j.batch_id, []);
    groups.get(j.batch_id).push(j);
  });

  // A group sorts where its first job would: a season with one episode
  // downloading sits among the downloads, ahead of a season still waiting.
  const entries = [
    ...loose.map(j => ({lead: j, html: () => _buildJobCard(j)})),
    ...[...groups].map(([batchId, jobs]) => {
      _dlSorted(jobs);
      const label = jobs.find(j => j.batch_label)?.batch_label || window.t('ui.dl.group');
      return {lead: jobs[0], html: () => _buildJobGroup(batchId, label, jobs)};
    }),
  ].sort((a, b) => _jobOrder(a.lead, b.lead));

  container.innerHTML = entries.map(e => e.html()).join('');
  updateActiveSection();
}

// A new job can belong to a group, can be filtered out, and can change where
// every other entry sorts. Inserting a node at the top guessed at all three;
// re-rendering answers them.
function addJobCard(job) {
  renderAllJobCards();
}

function updateActiveSection() {
  renderDlStats();
}

function updateActiveBadge() {
  const counts = _bucketCounts([..._jobs.values()]);
  const count = counts.running + counts.waiting + counts.scheduled;
  const badge = document.getElementById('active-jobs-badge');
  if (count>0) {
    badge.style.display='';
    badge.textContent=count;
    badge.title = [window.t('ui.dl.nRunning', {count: counts.running}), window.t('ui.dl.nWaiting', {count: counts.waiting}),
                   counts.scheduled ? window.t('ui.dl.nScheduled', {count: counts.scheduled}) : '']
      .filter(Boolean).join(' · ');
  }
  else badge.style.display='none';
  updateActiveSection();
}

function handleProgressEvent(msg) {
  const job = _jobs.get(msg.job_id);
  if (job) {
    job.progress = { phase:msg.phase, encoder:msg.encoder, engine:job.progress?.engine || null, current:msg.current, total:msg.total, pct:msg.pct, speed:msg.speed||0,
                     bytes_speed:msg.bytes_speed||0, eta:msg.eta||null,
                     bytes_done:msg.bytes_done||0, bytes_total:msg.bytes_total ?? null,
                     bytes_total_estimated:msg.bytes_total_estimated !== false };
    const phase = msg.phase || _jobPhases[msg.job_id] || 'running';
    const prevPhase = _jobPhases[msg.job_id];
    _jobPhases[msg.job_id] = phase;
    if (phase !== prevPhase) {
      _updateSteps(msg.job_id, phase);
      if (msg.phase) _setPhaseBadge(msg.job_id, phase);
    }
  }
  // Update bar and info without full card rebuild
  const bar = document.getElementById(`job-bar-${msg.job_id}`);
  if (bar) bar.style.width = msg.pct + '%';
  const info = document.getElementById(`job-info-${msg.job_id}`);
  // Same builder as the initial render, so a live frame cannot quietly drop
  // the size the card was showing a moment ago.
  if (info) info.textContent = _jobInfoText(job ? job.progress : msg, 'running');
}

// Which downloader fetches the job now: aria2c, yt-dlp or the built-in one.
function _engineLabel(engine) {
  return ({'aria2c': 'aria2c', 'yt-dlp': 'yt-dlp', 'interno': window.t('ui.dl.internalEngine')})[engine] || engine || '';
}

function handleEngineEvent(jobId, engine) {
  const job = _jobs.get(jobId);
  if (job) job.progress = {...(job.progress || {}), engine: engine || null};
  const badge = document.getElementById(`job-engine-${jobId}`);
  if (!badge) return;
  badge.textContent = _engineLabel(engine);
  badge.hidden = !engine;
}

// Badge and card border follow the phase. Called from both the status events
// and the progress frames: a yt-dlp audio track emits only progress frames
// (phase audio_<lang>), never a status event, so the badge read "Video" for it.
function _setPhaseBadge(jobId, phase) {
  const badge = document.getElementById(`job-badge-${jobId}`);
  if (badge) {
    badge.className = `badge ${_phaseBadge(phase)} flex-shrink-0`;
    badge.textContent = _phaseLabel(phase);
  }
  const card = document.getElementById(`job-card-${jobId}`);
  if (card) card.style.borderLeftColor = _phaseBorder(phase);
}

function handlePhaseEvent(jobId, phase) {
  _jobPhases[jobId] = phase;
  const job = _jobs.get(jobId);
  if (job) {
    job.status = 'running';
    if (phase === 'converting') job.progress = {...job.progress, phase, pct:0, encoder:null};
  }

  _setPhaseBadge(jobId, phase);
  const bar = document.getElementById(`job-bar-${jobId}`);
  if (bar) {
    bar.className = `progress-bar ${_phaseBar(phase)} progress-bar-striped progress-bar-animated job-progress-bar`;
    const isIndeterminate = phase === 'joining' || phase === 'merging' || _stepOf(phase) === 'audio';
    if (isIndeterminate) bar.style.width = '100%';
    if (phase === 'converting') bar.style.width = '0%';
  }
  const info = document.getElementById(`job-info-${jobId}`);
  if (info) {
    const isIndeterminate = phase === 'joining' || phase === 'merging';
    if (isIndeterminate) info.textContent = _phaseLabel(phase) + '...';
    if (phase === 'converting') info.textContent = window.t('ui.dl.conversionWaiting') + '…';
  }
  _updateSteps(jobId, phase);
  // A conversion cannot be paused: the button goes.
  if (phase === 'converting') renderAllJobCards();
}

function handleDoneEvent(jobId, outputPath) {
  delete _jobPhases[jobId];
  const job = _jobs.get(jobId);
  if (job) { job.status='done'; job.output_path=outputPath; }
  _updateSteps(jobId, 'done');

  const card = document.getElementById(`job-card-${jobId}`);
  if (card) card.classList.add('is-done');
  const badge = document.getElementById(`job-badge-${jobId}`);
  if (badge) { badge.className='badge bg-success-lt flex-shrink-0'; badge.textContent=window.t("dynamic.ui8"); }
  const bar = document.getElementById(`job-bar-${jobId}`);
  if (bar) {
    bar.style.width='100%';
    bar.className='progress-bar phase-bar-done bg-success job-progress-bar';
  }
  const info = document.getElementById(`job-info-${jobId}`);
  if (info) info.textContent=window.t("dynamic.ui8");
  const stop = document.getElementById(`job-stop-${jobId}`);
  if (stop) stop.innerHTML='';

  // The edits above keep this one card right immediately. A finished job has
  // also left the "in corso" bucket, though, which moves it in the order,
  // changes its batch's summary, and under a filter may mean it no longer
  // belongs on screen at all - none of which a card can do to itself.
  renderAllJobCards();
  updateActiveBadge();
  // Refresh file manager if open
  if (document.getElementById('page-files')?.style.display!=='none') loadFiles();
}

function handleErrorEvent(jobId, message) {
  delete _jobPhases[jobId];
  const job = _jobs.get(jobId);
  if (job) { job.status='error'; job.error=message; }

  const card = document.getElementById(`job-card-${jobId}`);
  if (card) card.classList.add('is-error');
  const badge = document.getElementById(`job-badge-${jobId}`);
  if (badge) { badge.className='badge bg-danger-lt flex-shrink-0'; badge.textContent=window.t("dynamic.ui9"); }
  const bar = document.getElementById(`job-bar-${jobId}`);
  if (bar) { bar.className='progress-bar phase-bar-error bg-danger job-progress-bar'; bar.style.width='100%'; }
  const info = document.getElementById(`job-info-${jobId}`);
  if (info) info.textContent = message === 'Annullato' ? window.t("dynamic.ui10") : (message || window.t("dynamic.ui9"));
  const stop = document.getElementById(`job-stop-${jobId}`);
  if (stop) stop.innerHTML='';

  // Same reason as handleDoneEvent: a failed job has changed bucket.
  renderAllJobCards();
  updateActiveBadge();
}

async function fireNow(jobId) {
  try {
    await api.post(`/api/download/${jobId}/fire`);
  } catch(e) { showToast(errText(e), 'danger'); }
}

async function cancelJob(jobId) {
  if (!await scConfirm(window.t('ui.dl.confirmStop'))) return;
  try {
    await api.del(`/api/download/${jobId}`);
  } catch(e) { showToast(errText(e), 'danger'); }
}

async function cancelAllJobs() {
  const active = [..._jobs.values()].filter(_isUnfinished);
  if (!active.length) { showToast(window.t('ui.dl.nothingToCancel'), 'info'); return; }
  if (!await scConfirm(window.t('ui.dl.confirmCancelAll', {count: active.length}))) return;
  try {
    const result = await api.post('/api/download/all/cancel');
    showToast(window.t('ui.dl.cancelledProcesses', {count: result.cancelled}), 'info');
    await refreshJobs();
  } catch (e) { showToast(errText(e, window.t('ui.dl.cancelAllError')), 'danger'); }
}

// The list is normally kept current by the event stream. This re-reads it from
// the server for the times that is not enough — a laptop coming back from
// sleep, a proxy that closed the connection, a tab that fell far behind.
async function refreshJobs() {
  const btn = document.getElementById('dl-refresh-btn');
  if (btn) btn.disabled = true;
  try {
    const jobs = await api.get('/api/jobs');
    _jobs.clear();
    jobs.forEach(j => _jobs.set(j.job_id, j));
    renderAllJobCards();
    updateActiveBadge();
  } catch (e) {
    showToast(errText(e, window.t('ui.dl.refreshError')), 'danger');
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function retryJob(jobId) {
  // The server replaces the failed entry with a new job; job_dismissed and
  // job_created on the stream move the card.
  try {
    await api.post(`/api/download/${jobId}/retry`);
  } catch(e) { showToast(errText(e), 'danger'); }
}

async function retryFailed() {
  const failed = [..._jobs.values()].filter(j => j.status === 'error').map(j => j.job_id);
  const results = await Promise.allSettled(failed.map(id => api.post(`/api/download/${id}/retry`)));
  const refused = results.filter(r => r.status === 'rejected').length;
  if (refused) showToast(window.t("downloads.notQueued", {count: refused}), 'warning');
}

async function dismissJob(jobId) {
  try {
    await api.del(`/api/download/${jobId}`);
  } catch(e) { showToast(errText(e), 'danger'); }
}

// Failed jobs are not "finished" here: clearing them used to throw away the
// only list of what still had to be downloaded.
async function clearFinished() {
  const finished = [..._jobs.entries()]
    .filter(([,j]) => j.status==='done'||j.status==='cancelled')
    .map(([id]) => id);
  if (!finished.length) return;
  if (!await scConfirm(window.t('ui.dl.confirmClearFinished', {count: finished.length}))) return;
  // allSettled, so one refusal does not abandon the rest: every job that
  // can go, goes.
  await Promise.allSettled(finished.map(id => api.del(`/api/download/${id}`)));
  // UI cleanup handled by job_dismissed SSE; also clean locally in case SSE lags.
  // Re-rendered rather than each node removed: a batch whose jobs have all
  // gone would otherwise keep its heading, sitting above nothing.
  for (const id of finished) _jobs.delete(id);
  renderAllJobCards();
  updateActiveBadge();
}

async function clearErrors() {
  const failed = [..._jobs.entries()]
    .filter(([, j]) => j.status === 'error')
    .map(([id]) => id);
  if (!failed.length) return;
  if (!await scConfirm(window.t('ui.dl.confirmClearFailed', {count: failed.length}))) return;
  await Promise.allSettled(failed.map(id => api.del(`/api/download/${id}`)));
  for (const id of failed) _jobs.delete(id);
  renderAllJobCards();
  updateActiveBadge();
}


// ── Delegated handlers ───────────────────────────────────────────────────────

registerActions({
  'jobs:refresh':     () => refreshJobs(),
  'jobs:clear':       () => clearFinished(),
  'jobs:clearErrors':  () => clearErrors(),
  'jobs:filter':      d => setDlFilter(d.filter),
  'jobs:fire':        d => fireNow(d.job),
  'jobs:cancel':      d => cancelJob(d.job),
  'jobs:pause':       d => pauseJob(d.job),
  'jobs:resume':      d => resumeJob(d.job),
  'jobs:cancelAll':   () => cancelAllJobs(),
  'jobs:retry':       d => retryJob(d.job),
  'jobs:retryFailed': () => retryFailed(),
  'jobs:dismiss':     d => dismissJob(d.job),
  'jobs:toggleGroup': d => toggleJobGroup(d.batch),
  'jobs:pauseGroup':  d => pauseJobGroup(d.batch),
  'jobs:resumeGroup': d => resumeJobGroup(d.batch),
  'jobs:cancelGroup': d => cancelJobGroup(d.batch),
});


// The filter is in the address; which batches are folded away is not. A set of
// collapsed ids would make the link longer than the page it points at, and it
// is the cheapest state on screen to restore by hand.
registerPageHash('downloads', {
  read: () => ({ params: { f: _dlFilter === 'all' ? null : _dlFilter } }),
  apply: params => {
    // "active" was the single bucket before #26 split it; old links land on
    // what it mostly meant. Anything else unknown shows everything.
    const f = params.f === 'active' ? 'running' : params.f;
    _dlFilter = DL_BUCKETS.includes(f) ? f : 'all';
    setActivePill('dl-filters', _dlFilter);
  },
});
