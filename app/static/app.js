/* StreamingCommunity Web Panel — app.js */

// ── State ──────────────────────────────────────────────────────────────────────
let currentDomain = '';
let currentVersion = '';
let currentSource = 'streamingcommunity'; // 'streamingcommunity' (default) | 'animeunity' | 'raiplay'
let _searchResults = [];
let _libraries = [];
let _jobPhases = {};      // job_id → current phase string
const _jobs = new Map();  // job_id → job dict (source of truth)
let _animeCtx = {};       // context for anime episode browser
let _requestStatus = {};  // external_id → { id, status } for the result cards

function itemYear(item) {
  const d = item.release_date || item.last_air_date || '';
  return d ? d.slice(0, 4) : null;
}

// A YYYY-MM-DD release date as a short date in the panel's language, or null.
function releaseDateLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  if (!m) return null;
  const day = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  if (Number.isNaN(day.getTime())) return null;
  return new Intl.DateTimeFormat(document.documentElement.lang || 'it', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(day);
}

// ── Init ───────────────────────────────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', async () => {
  if (!await initAuth()) return;
  const theme = document.getElementById('setting-theme');
  if (theme) {
    theme.value = document.documentElement.dataset.theme || 'dark';
    theme.addEventListener('change', () => {
      const value = theme.value || 'dark';
      document.documentElement.dataset.theme = value;
      try { localStorage.setItem('sc-panel-theme', value); } catch (_) { /* session-only */ }
    });
  }

  // Load the General notification preference before any page can emit a
  // toast. This keeps Download and the other pages on the same switch even
  // when Settings has not been opened during this session.
  if (typeof _loadAppSettings === 'function') await _loadAppSettings();

  // Routing happens here, not at the end. It needs the permissions and
  // nothing else, and everything below used to run first — for an
  // administrator that was three more round trips, spent staring at whatever
  // page the markup happened to have left visible.
  routeFromHash();
  // First-run wizard: only for a manager whose settings say it is not done.
  if (typeof window.startSetupWizard === 'function') window.startSetupWizard();

  // Started, not awaited. The page is already on screen; these fill in the
  // domain badge and the candidate banner around it.
  if (can('REQUEST') || can('DOWNLOAD') || can('MANAGE_SETTINGS')) {
    ensureDomain();
    startDomainRecoveryPolling();
  }
  if (can('DOWNLOAD')) { _toolsPresenceArmed = true; loadToolsPresence(); }
  if (can('DOWNLOAD') || can('MANAGE_REQUESTS')) {
    connectGlobalStream();
  } else {
    // Without access to the job stream there is nothing to push on, so the bell
    // polls instead. Cheap: one indexed count per minute.
    setInterval(refreshNotifications, 60000);
  }
  if (can('VIEW_LIBRARY')) { setupFileManager(); loadSidebarDisk(); }
  setupSettingsTabs();
  setupSearchDebounce();
  renderSearchFilters();
  refreshNotifications();
  refreshQueueBadge();
  checkForkUpdate();
});

function defaultPage() {
  if (can('REQUEST') || can('DOWNLOAD')) return 'search';
  if (can('MANAGE_REQUESTS')) return 'requests';
  if (can('VIEW_LIBRARY')) return 'files';
  return 'search';
}

// ── Domain ─────────────────────────────────────────────────────────────────────

// currentDomain and currentVersion, guaranteed, without anyone having to know
// whether the boot has got there yet.
//
// Routing no longer waits for the domain, so a search or a pasted title link
// can run before it is known — which is how the episode list once ended up
// sending an empty version and being told "field required". Everything that
// needs the source awaits this instead of reading a global that may still be
// empty. One request, shared by every caller.
let _domainReady = null;
let _domainStatusLoading = null;

function ensureDomain() {
  if (!_domainReady) _domainReady = loadDomainStatus();
  return _domainReady;
}

function loadDomainStatus() {
  if (!_domainStatusLoading) {
    _domainStatusLoading = _readDomainStatus().finally(() => { _domainStatusLoading = null; });
  }
  return _domainStatusLoading;
}

function _domainAgeText(seconds) {
  if (typeof seconds !== 'number' || !isFinite(seconds) || seconds < 0) return '';
  if (seconds < 60) return '<1 min';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  return `${Math.floor(seconds / 3600)} h`;
}

async function _readDomainStatus() {
  try {
    const data = await api.get('/api/domain');
    const previous = currentDomain;
    currentDomain = data.domain || '';
    currentVersion = data.version || '';
    // A refresh of the current page may call ensureDomain again. The new
    // configuration is ready; do not make that call wait on itself.
    _domainReady = Promise.resolve();
    const badge = document.getElementById('domain-badge');
    // Green only when the domain was verified recently. Paused or not
    // verified is alive but unproven: yellow, with how long ago it last was.
    // A server without `status` (older build) reads as "ok", as before.
    const status = data.status || 'ok';
    if (data.valid && status === 'ok') {
      badge.className = 'badge bg-success';
      badge.textContent = currentDomain;
      badge.title = '';
    } else if (data.valid) {
      const age = _domainAgeText(data.verified_age);
      const key = status === 'paused' ? 'domain.badge.paused' : 'domain.badge.unverified';
      badge.className = 'badge bg-warning text-dark';
      badge.textContent = `${currentDomain} · ${window.t(key)}`;
      badge.title = age ? window.t('domain.badge.verifiedAgo', {age}) : window.t('domain.badge.neverVerified');
      badge.textContent += age ? ` (${age})` : '';
    } else {
      badge.className = 'badge bg-danger';
      badge.textContent = window.t("dynamic.ui91");
      // Only when the visitor did not ask for somewhere in particular. This
      // resolves after routing now, and a link to #/files must not be
      // overruled by a domain check that finished late.
      if (!parseHash()) openSettings();
    }
    if (previous && currentDomain && previous !== currentDomain) await _refreshDomainViews();
  } catch(e) { console.error('loadDomainStatus:', e); }
  finally { loadDomainCandidate(); }
}

async function _refreshDomainViews() {
  // Drop source-derived caches, preserving the URL's query/filter/season.
  if (typeof _homeCache !== 'undefined') {
    for (const key of Object.keys(_homeCache)) {
      if (key.startsWith('streamingcommunity:') || key.startsWith('all:')) delete _homeCache[key];
    }
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem('sc.search.return') || 'null');
    if (saved?.results?.some(item => !item.source || item.source === 'streamingcommunity')) {
      delete saved.results;
      sessionStorage.setItem('sc.search.return', JSON.stringify(saved));
    }
  } catch (_) { /* unavailable browser storage is harmless */ }
  if (currentSource === 'streamingcommunity') {
    if (typeof _searchAbort !== 'undefined') _searchAbort?.abort();
    if (typeof _cancelCatalogWork === 'function') _cancelCatalogWork();
    _searchResults = []; _requestStatus = {};
    if (typeof _routePage !== 'undefined' && _routePage === 'search') {
      const query = document.getElementById('search-input')?.value.trim();
      if (query) await doSearch();
      else await showStartPage();
    }
  }
  if (typeof _tp !== 'undefined' && _tp?.source === 'streamingcommunity') {
    const route = {type: _tp.type, id: _tp.id, slug: _tp.slug, source: _tp.source, season: _tp.season};
    ++_tpToken; // Discard old metadata/episode responses even on a hidden title.
    _tp = null;
    if (typeof _routePage !== 'undefined' && _routePage === 'detail') await loadTitlePage(route);
  }
}

// ── Source domain moved ────────────────────────────────────────────────────────
//
// Proposals require confirmation unless automatic application is enabled.
// Polling also synchronizes applied changes when an SSE event was missed.

let _domainCandidate = null;
let _domainRecoveryStatus = 'idle';
let _domainRecoveryTimer = null;
let _domainRecoveryLoading = false;

function startDomainRecoveryPolling() {
  if (_domainRecoveryTimer !== null) return;
  const poll = async () => {
    if (!document.hidden) await loadDomainCandidate();
    _domainRecoveryTimer = setTimeout(poll, _domainRecoveryStatus === 'checking' ? 2000 : 15000);
  };
  _domainRecoveryTimer = setTimeout(poll, 0);
}

// The header title is set per page; a language switch must re-render it
// from the current page, not from the static default in the template.
function _syncPageTitle(page) {
  const pageTitle = document.getElementById('page-title');
  if (pageTitle) pageTitle.textContent = {
    search: t('nav.search'), archive:'', downloads:'', files:'',
    requests:'', 'my-requests':t('nav.myRequests'),
    detail:'', settings:t('nav.settings'),
  }[page] ?? t('nav.search');
}

window.addEventListener('sc:language-changed', () => {
  _syncPageTitle(typeof _routePage !== 'undefined' ? _routePage : 'search');
  const badge = document.getElementById('domain-badge');
  if (badge && !currentDomain) badge.textContent = window.t('dynamic.ui91');
  renderDomainBanner();
});

async function loadDomainCandidate() {
  if (_domainRecoveryLoading) return;
  _domainRecoveryLoading = true;
  try {
    const data = await api.get('/api/domain/candidate');
    _domainCandidate = data.candidate || null;
    _domainRecoveryStatus = data.status || (_domainCandidate ? 'found' : 'idle');
    renderDomainBanner();
    if (data.current && data.current !== currentDomain) await loadDomainStatus();
  } catch (e) { /* a missing banner is not worth a console error */ }
  finally { _domainRecoveryLoading = false; }
}

function renderDomainBanner() {
  const banner = document.getElementById('domain-banner');
  if (!banner) return;
  const found = _domainRecoveryStatus === 'found' && !!_domainCandidate;
  if (!found && !['checking', 'not_found', 'error'].includes(_domainRecoveryStatus)) { banner.style.display = 'none'; return; }
  document.getElementById('domain-banner-message').textContent = window.t('domain.recovery.' + (found ? 'found' : _domainRecoveryStatus));
  document.getElementById('domain-banner-host').textContent = found ? _domainCandidate.host : '';
  document.getElementById('domain-banner-apply').hidden = !found;
  document.getElementById('domain-banner-dismiss').hidden = !found;
  banner.style.display = '';
}

async function applyDomainCandidate() {
  if (!_domainCandidate) return;
  const btn = document.getElementById('domain-banner-apply');
  btn.disabled = true;
  try {
    // The host is echoed back as a confirmation token: the server compares it
    // with what it found and refuses a mismatch rather than trusting it.
    const data = await api.post('/api/domain/candidate/apply', {domain: _domainCandidate.host});
    showToast(window.t('dynamic.domainUpdated', {domain: data.domain}), 'success');
    _domainCandidate = null;
    renderDomainBanner();
    await loadDomainStatus();
  } catch (e) {
    showToast(errText(e, window.t("dynamic.ui92")), 'danger');
  } finally { btn.disabled = false; }
}

async function dismissDomainCandidate() {
  if (!await scConfirm(window.t('ui.domain.confirmDismiss'))) return;
  try {
    await api.post('/api/domain/candidate/dismiss');
  } catch (e) { /* clearing a banner is best effort */ }
  _domainCandidate = null;
  renderDomainBanner();
}

// First run without yt-dlp or FFmpeg: say so, once, and point at the settings
// where the check and the install are. Nothing is installed from here.
const _TOOLS_DISMISS_KEY = 'sc.toolsBanner.dismissed';

function _toolsDismissed() {
  try { return JSON.parse(localStorage.getItem(_TOOLS_DISMISS_KEY) || '[]'); }
  catch (e) { return []; }
}

function _setToolsDismissed(list) {
  try { localStorage.setItem(_TOOLS_DISMISS_KEY, JSON.stringify(list)); }
  catch (e) { /* private window: the banner just shows again next time */ }
}

// Armed by the boot once it knows this user may download; from then on every
// page change and every successful install re-checks, so an installed tool
// takes the banner down without a reload. Before that, showPage() stays quiet:
// the boot's own call is the first one.
let _toolsPresenceArmed = false;
// Only the newest answer may paint: a slow reply from before an install must
// not put the banner back after a newer one took it down.
let _toolsPresenceSeq = 0;

async function loadToolsPresence() {
  const seq = ++_toolsPresenceSeq;
  try {
    const presence = await api.get('/api/domain/tools/presence');
    if (seq === _toolsPresenceSeq) renderToolsBanner(presence);
  } catch (e) { /* the banner is a hint, not worth a console error */ }
  loadEnginesBanner();
}

// ── External engines: update banner ──────────────────────────────────────────
// Same shell banner pattern as the tools one. The server caches GitHub's answer
// for six hours, so calling this on every navigation costs nothing usually.
const ENGINE_NAMES = {ytdlp: 'yt-dlp', aria2: 'aria2c', ffmpeg: 'FFmpeg'};
const ENCODER_NAMES = {nvenc: 'NVENC', amf: 'AMF'};
let _enginesSeq = 0;

/** Identifies one offer, so a dismissal ends when the offer changes (new release, new gap). */
function engineDismissKey(key, snap) {
  if (key === 'ffmpeg') return 'ffmpeg:' + ((snap.ffmpeg && snap.ffmpeg.gpu_gaps) || []).join('+');
  return key + ':' + ((snap[key] && snap[key].latest) || '');
}

/** Pure: the offers still to show, given the dismissals already made. */
function enginesBannerItems(snap, dismissed) {
  if (!snap || !Array.isArray(snap.banner)) return [];
  return snap.banner
    .map(key => ({key, id: engineDismissKey(key, snap)}))
    .filter(item => !(dismissed || []).includes(item.id));
}

function _enginesDismissed() {
  try { return JSON.parse(localStorage.getItem('sc.enginesDismissed') || '[]'); } catch (e) { return []; }
}

async function loadEnginesBanner() {
  const seq = ++_enginesSeq;
  try {
    const snap = await api.get('/api/domain/engines');
    if (seq === _enginesSeq) renderEnginesBanner(snap);
  } catch (e) { /* a hint, not worth a console error */ }
}

function renderEnginesBanner(snap) {
  const banner = document.getElementById('engines-banner');
  if (!banner) return;
  const items = enginesBannerItems(snap, _enginesDismissed());
  banner.dataset.ids = JSON.stringify(items.map(item => item.id));
  if (!items.length) { banner.style.display = 'none'; return; }
  const sentences = items.map(item => item.key === 'ffmpeg'
    ? t('engines.banner.gap', {backends: snap.ffmpeg.gpu_gaps.map(b => ENCODER_NAMES[b] || b).join(', ')})
    : t('engines.banner.update', {name: ENGINE_NAMES[item.key], latest: snap[item.key].latest || ''}));
  document.getElementById('engines-banner-message').textContent =
    `${sentences.join(' ')} ${t('engines.banner.where')}`;
  banner.style.display = '';
}

function dismissEnginesBanner() {
  const banner = document.getElementById('engines-banner');
  if (!banner) return;
  let ids = [];
  try { ids = JSON.parse(banner.dataset.ids || '[]'); } catch (e) { ids = []; }
  try {
    localStorage.setItem('sc.enginesDismissed', JSON.stringify([..._enginesDismissed(), ...ids]));
  } catch (e) { /* private mode: the banner simply returns next time */ }
  banner.style.display = 'none';
}

/** Pure: which tools the banner names, and which dismissals survive. */
function toolsBannerState(presence, dismissed) {
  presence = presence || {};
  // Once a tool is installed, a later dismissal of it no longer matters.
  const kept = (dismissed || []).filter(k => !presence[k]);
  const missing = ['ytdlp', 'ffmpeg'].filter(k => !presence[k] && !kept.includes(k));
  return {kept, missing};
}

// The banner points at the Download tab: its first section, Hardware, holds
// "Controlla yt-dlp" and "Aggiorna FFmpeg". Same #/settings/<tab> address a
// pasted link uses, so the router picks the tab, not a second mechanism.
function openToolsSettings() {
  navigate('settings', ['download']);
}

function renderToolsBanner(presence) {
  const banner = document.getElementById('tools-banner');
  if (!banner) return;
  const dismissed = _toolsDismissed();
  const {kept, missing} = toolsBannerState(presence, dismissed);
  if (kept.length !== dismissed.length) _setToolsDismissed(kept);
  if (!missing.length) { banner.style.display = 'none'; banner.dataset.missing = ''; return; }
  const names = missing.map(k => k === 'ytdlp' ? window.t('ui.tools.ytdlp') : window.t('ui.tools.ffmpeg'));
  document.getElementById('tools-banner-message').textContent =
    window.t('ui.tools.missing', {names: names.join(window.t('ui.tools.and'))});
  banner.style.display = '';
  banner.dataset.missing = missing.join(',');
}

function dismissToolsBanner() {
  const banner = document.getElementById('tools-banner');
  if (!banner) return;
  const missing = (banner.dataset.missing || '').split(',').filter(Boolean);
  _setToolsDismissed([..._toolsDismissed(), ...missing]);
  banner.style.display = 'none';
}

// The banner is the shell's, not the search page's: it is about the source
// every page reads from, and it happens to be rendered above the first one.
registerActions({
  'domain:apply':   () => applyDomainCandidate(),
  'domain:dismiss': () => dismissDomainCandidate(),
  'tools:dismiss':  () => dismissToolsBanner(),
  'tools:settings': () => openToolsSettings(),
  'engines:dismiss': () => dismissEnginesBanner(),
  'engines:settings': () => openToolsSettings(),
  // The sidebar's nav. The page name rides on the same data-page the active
  // highlight already reads, so the two cannot disagree about which link is
  // which. Through navigate(), not showPage(), so a click leaves an address
  // behind and Back works between sections.
  'nav':            d => navigate(d.page),
});

// ── Navigation ─────────────────────────────────────────────────────────────────

// Through Bootstrap's Collapse, not by pulling `.show` off the menu: the
// toggler draws its bars/X from its own `aria-expanded`, which only the
// Collapse updates — stripping the class by hand closed the menu and left the
// X on screen (#25). The fallback keeps the two in step if the bundle is absent.
function closeMobileMenu() {
  const menu = document.getElementById('sidebar-menu');
  if (!menu || !menu.classList.contains('show')) return;
  const Collapse = window.tabler?.Collapse;
  if (Collapse) {
    Collapse.getOrCreateInstance(menu, { toggle: false }).hide();
    return;
  }
  menu.classList.remove('show');
  document.querySelectorAll('[data-bs-target="#sidebar-menu"]').forEach(t => {
    t.classList.add('collapsed');
    t.setAttribute('aria-expanded', 'false');
  });
}

// `params` arrives from the address. It is applied before the loaders run, so
// a page restored from a link renders its own state once rather than rendering
// the default and then correcting itself.
function showPage(page, params = null) {
  closeMobileMenu();
  if (params) PAGE_HASH[page]?.apply?.(params);
  ['search','archive','help','downloads','files','requests','my-requests','detail','settings'].forEach(p => {
    const el = document.getElementById(`page-${p}`);
    if (el) el.style.display = p === page ? '' : 'none';
  });
  _syncPageTitle(page);
  document.querySelectorAll('.nav-link[data-page]').forEach(el =>
    el.classList.toggle('active', el.dataset.page === page));
  // Set before the loaders, so anything they call that writes the address —
  // a filter applying itself, a season loading — knows which page it is on.
  _routePage = page;
  if (page === 'search') searchPageEnter();
  if (page === 'archive') archivePageEnter();
  if (page === 'help') helpPageEnter();
  if (page === 'downloads') refreshJobs();
  if (page === 'files') loadFiles();
  if (page === 'requests') loadRequestQueue();
  if (page === 'my-requests') loadMyRequests();
  // A local check (no network): picks up a tool installed meanwhile.
  if (_toolsPresenceArmed) loadToolsPresence();
  // Every page has an address now. This used to do the opposite — strip the
  // hash on the way out of the two pages that had one — because they were the
  // only two, and leaving a stale title in the bar meant the next reload
  // reopened a title the user had left. With all of them addressed there is
  // no stale case to clean up: the address simply follows the page.
  //
  // replaceState, never location.hash: assigning fires hashchange and would
  // route straight back into here.
  syncHash(page);
}

// ── Spazio disco, nella sidebar ──────────────────────────────────────────────

// The library volume, in the sidebar, under the source it fills.
//
// One volume only: the libraries are nearly always folders on one mount, and
// three identical bars said nothing. Where they genuinely differ, the fullest
// is the one worth warning about.
async function loadSidebarDisk() {
  const box = document.getElementById('sidebar-disk');
  if (!box || !can('VIEW_LIBRARY')) return;
  try {
    const data = await api.get('/api/files/disk-usage');
    const volumes = (data.volumes || []).filter(v => v.total > 0);
    if (!volumes.length) { box.hidden = true; return; }
    const v = volumes.reduce((a, b) => (a.used / a.total >= b.used / b.total ? a : b));
    const pct = Math.min(100, Math.round(v.used / v.total * 100));
    box.hidden = false;
    const fill = document.getElementById('sb-disk-fill');
    fill.style.width = `${pct}%`;
    // Colour only where it means something: a nearly full volume is the one
    // fact here worth interrupting for.
    fill.className = diskLevel(pct);
    document.getElementById('sb-disk-text').textContent =
      window.t('ui.disk.freeOf', {free: fmtBytes(v.free), total: fmtBytes(v.total)});
    box.title = window.t('ui.files.diskUsed', {pct, paths: (v.paths || []).join(', ')});
  } catch {
    box.hidden = true;    // a figure nobody can read is worse than none
  }
}

// ── Vocabolario notifiche ────────────────────────────────────────────────────
//
// Mirrors notify.ALL_EVENTS on the server. The bell reads the icons; the
// per-channel picker in Impostazioni reads the labels and the grouping.

const NOTIFICATION_ICONS = {
  request_created: 'ti-inbox',
  request_joined: 'ti-users',
  request_approved: 'ti-circle-check',
  request_denied: 'ti-circle-x',
  request_downloading: 'ti-download',
  request_completed: 'ti-device-tv',
  request_failed: 'ti-alert-triangle',
  request_needs_attention: 'ti-alert-circle',
  request_available: 'ti-library',
  download_completed: 'ti-circle-check',
  download_failed: 'ti-alert-triangle',
  download_batch_completed: 'ti-checkbox',
  download_batch_failed: 'ti-alert-octagon',
  watch_needs_approval: 'ti-bell-question',
  watch_auto_approved: 'ti-bell-check',
  watch_languages_differ: 'ti-language',
  source_domain_found: 'ti-world-search',
  source_domain_applied: 'ti-world-check',
  hook_failed: 'ti-webhook-off',
};

const NOTIFICATION_LABELS = {
  get request_created() { return window.t("dynamic.extra23"); },
  get request_joined() { return window.t("dynamic.extra24"); },
  get request_approved() { return window.t("dynamic.extra25"); },
  get request_denied() { return window.t("dynamic.extra26"); },
  get request_downloading() { return window.t("dynamic.extra27"); },
  get request_completed() { return window.t("dynamic.extra28"); },
  get request_failed() { return window.t("dynamic.extra29"); },
  get request_needs_attention() { return window.t("dynamic.extra30"); },
  get request_available() { return window.t("dynamic.ui15"); },
  get download_completed() { return window.t("dynamic.extra31"); },
  get download_failed() { return window.t("dynamic.extra32"); },
  get download_batch_completed() { return window.t("dynamic.extra33"); },
  get download_batch_failed() { return window.t("dynamic.extra34"); },
  get watch_needs_approval() { return window.t("dynamic.extra35"); },
  get watch_auto_approved() { return window.t("dynamic.extra36"); },
  get watch_languages_differ() { return window.t("dynamic.extra37"); },
  get source_domain_found() { return window.t("dynamic.extra38"); },
  get source_domain_applied() { return window.t("dynamic.extra39"); },
  get hook_failed() { return window.t("dynamic.extra40"); },
};

// Explicit order, so the picker does not depend on object key order.
const NOTIFICATION_EVENT_GROUPS = [
  {
    get label() { return window.t("dynamic.extra41"); },
    events: ['request_created', 'request_joined', 'request_approved', 'request_denied',
             'request_downloading', 'request_completed', 'request_failed',
             'request_needs_attention', 'request_available'],
  },
  {
    get label() { return window.t("dynamic.extra42"); },
    events: ['download_completed', 'download_failed',
             'download_batch_completed', 'download_batch_failed'],
  },
  {
    get label() { return window.t("dynamic.extra44"); },
    events: ['source_domain_found', 'source_domain_applied'],
  },
  {
    label: 'Hook',
    events: ['hook_failed'],
  },
];

const ALL_NOTIFICATION_EVENTS = NOTIFICATION_EVENT_GROUPS.flatMap(g => g.events);
