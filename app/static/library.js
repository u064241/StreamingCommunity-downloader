// ── Library associations ──────────────────────────────────────────────────────
//
// Which folder holds which title (app/library.py). Shown on a title's page:
// that title's folders, with the same modal to add or correct one. MANAGE_SETTINGS
// only, like the endpoints behind them.
//
// There is no "reject" button. Changing the id or the folder is the correction.

const LIB_SOURCE_PREFIX = { streamingcommunity: 'SC', animeunity: 'AU' };
const LIB_ORIGIN = {
  download: { get label() { return t('ui.lib.origin.download'); }, cls: 'bg-secondary-lt' },
  matched:  { get label() { return t('ui.lib.origin.matched'); },  cls: 'bg-yellow-lt' },
  manual:   { get label() { return t('ui.lib.origin.manual'); },   cls: 'bg-blue-lt' },
};

// What the modal is editing: {mode, association} for a correction, or
// {mode: 'create', key, title} for a new one. onSaved reloads whichever view
// opened it.
let _libModal = null;

function libIdLabel(source, id) {
  return `${LIB_SOURCE_PREFIX[source] || source} #${id}`;
}

// The title page speaks in route types; the registry in source + media type.
function libKeyForRoute(type, id, source = null) {
  source = source ?? (type === 'anime' ? 'animeunity' : 'streamingcommunity');
  const media_type = type === 'anime' ? 'anime' : (type === 'tv' ? 'episode' : 'film');
  return { source, media_type, external_id: String(id) };
}

function _libOffsets(a) {
  const parts = [];
  if (a.season_offset) parts.push(t('ui.lib.seasonsOffset', {offset: `${a.season_offset > 0 ? '+' : ''}${a.season_offset}`}));
  if (a.episode_offset) parts.push(t('ui.lib.episodesOffset', {offset: `${a.episode_offset > 0 ? '+' : ''}${a.episode_offset}`}));
  return parts.join(' · ');
}

function _libMissingLabel(a) {
  if (a.exists !== false) return '';
  const since = a.missing_since ? new Date(a.missing_since) : null;
  const label = since && !isNaN(since)
    ? t('ui.lib.missingSince', {date: since.toLocaleDateString('it-IT')}) : t('ui.lib.missing');
  return `<span class="badge bg-red-lt" title="${escapeHtml(t('ui.lib.missingTitle'))}">
            <i class="ti ti-folder-off me-1"></i>${escapeHtml(label)}</span>`;
}

// ── Title page card ───────────────────────────────────────────────────────────

let _libTitleRows = [];
let _libTitleKey = null;

async function libRenderTitleCard(route, title) {
  const card = document.getElementById('th-library-card');
  if (!card) return;
  if (!can('MANAGE_SETTINGS') || !route?.id) { card.hidden = true; return; }
  const key = libKeyForRoute(route.type, route.id, route.source);
  const stamp = `${key.source}/${key.media_type}/${key.external_id}`;
  _libTitleKey = { ...key, title, stamp };
  let rows;
  try {
    rows = (await api.get('/api/library/associations/title', key)).associations || [];
  } catch (e) { card.hidden = true; return; }
  // The page may have moved on to another title while this was in flight.
  if (_libTitleKey?.stamp !== stamp) return;
  _libTitleRows = rows;
  card.hidden = false;

  const list = rows.map(a => {
    const origin = LIB_ORIGIN[a.origin] || { label: a.origin, cls: 'bg-secondary-lt' };
    const offsets = _libOffsets(a);
    return `
      <div class="lib-card-row">
        <i class="ti ti-folder"></i>
        <div class="lib-card-main">
          <div class="text-truncate" title="${escapeHtml(a.folder)}">${escapeHtml(a.folder)}</div>
          <div class="lib-card-meta">
            <span class="badge ${origin.cls}">${escapeHtml(origin.label)}</span>
            ${offsets ? `<span class="lib-offsets">${escapeHtml(offsets)}</span>` : ''}
            ${_libMissingLabel(a)}
          </div>
        </div>
        <button class="btn btn-sm btn-ghost-secondary" data-action="lib:edit" data-id="${a.id}"
                title="${escapeHtml(t('ui.lib.edit'))}"><i class="ti ti-pencil"></i></button>
      </div>`;
  }).join('');

  document.getElementById('th-library').innerHTML = `
    ${list || `<p class="th-empty mb-2">${escapeHtml(t('ui.lib.noFolder'))}</p>`}
    <button class="btn btn-sm btn-outline-secondary w-100 mt-1" data-action="lib:associate">
      <i class="ti ti-folder-plus me-1"></i>${escapeHtml(t('ui.lib.associate'))}…
    </button>`;
}

// ── The modal ─────────────────────────────────────────────────────────────────

async function _libOpenModal(state) {
  _libModal = state;
  const a = state.association;
  const key = a || state.key;
  const isFilm = key.media_type === 'film';

  document.getElementById('lib-assoc-heading').textContent =
    state.mode === 'edit' ? t('ui.lib.edit') : t('ui.lib.associate');
  document.getElementById('lib-assoc-subject').textContent =
    (a ? a.title : state.title) || libIdLabel(key.source, key.external_id);
  document.getElementById('lib-assoc-source').textContent = LIB_SOURCE_PREFIX[key.source] || key.source;
  document.getElementById('lib-assoc-id').value = key.external_id;
  document.getElementById('lib-assoc-season').value = a ? a.season_offset : 0;
  document.getElementById('lib-assoc-episode').value = a ? a.episode_offset : 0;
  // A film has no seasons or episodes to place.
  document.getElementById('lib-assoc-offsets').hidden = isFilm;
  document.getElementById('lib-assoc-feedback').textContent = '';

  const select = document.getElementById('lib-assoc-folder');
  select.innerHTML = `<option value="">${escapeHtml(t('common.loading'))}</option>`;
  select.disabled = true;
  showModal('lib-assoc-modal');

  let folders = [];
  try {
    folders = (await api.get('/api/library/folders', { media_type: key.media_type })).folders || [];
  } catch (e) {
    document.getElementById('lib-assoc-feedback').textContent = errText(e, t('ui.lib.libraryError'));
  }
  if (_libModal !== state) return;
  const current = a?.folder || '';
  const options = folders.map(f =>
    `<option value="${escapeHtml(f)}"${f === current ? ' selected' : ''}>${escapeHtml(f)}</option>`);
  // A folder that went missing stays visible as what it was, so saving only
  // new offsets does not also move the association somewhere else.
  if (current && !folders.includes(current)) {
    options.unshift(`<option value="${escapeHtml(current)}" selected>${escapeHtml(current)} ${escapeHtml(t('ui.lib.missingSuffix'))}</option>`);
  }
  if (!current) options.unshift(`<option value="" selected>${escapeHtml(t('ui.lib.chooseFolder'))}…</option>`);
  select.innerHTML = options.join('');
  select.disabled = false;
  libPreview();
}

function libPreview() {
  const el = document.getElementById('lib-assoc-preview');
  if (!_libModal || !el) return;
  const key = _libModal.association || _libModal.key;
  if (key.media_type === 'film') { el.textContent = ''; return; }
  const so = parseInt(document.getElementById('lib-assoc-season').value, 10) || 0;
  const eo = parseInt(document.getElementById('lib-assoc-episode').value, 10) || 0;
  const pad = n => String(n).padStart(2, '0');
  const folder = document.getElementById('lib-assoc-folder').value;
  const where = folder ? ' ' + t('ui.lib.inFolder', {folder}) : '';
  if (1 + so < 0 || 1 + eo < 1) {
    el.textContent = t('ui.lib.invalidOffsets');
    return;
  }
  el.textContent = key.media_type === 'anime'
    ? t('ui.lib.previewAnime', {code: `S${pad(1 + so)}E${pad(1 + eo)}`, where})
    : t('ui.lib.previewSeries', {code: `S${pad(1 + so)}E${pad(1 + eo)}`, where});
}

async function libSave() {
  const state = _libModal;
  if (!state) return;
  const fb = document.getElementById('lib-assoc-feedback');
  const externalId = document.getElementById('lib-assoc-id').value.trim();
  const folder = document.getElementById('lib-assoc-folder').value;
  const so = parseInt(document.getElementById('lib-assoc-season').value, 10) || 0;
  const eo = parseInt(document.getElementById('lib-assoc-episode').value, 10) || 0;
  if (!externalId) { fb.textContent = t('ui.lib.idRequired'); return; }
  if (!folder) { fb.textContent = t('ui.lib.chooseFolder') + '.'; return; }

  const btn = document.getElementById('lib-assoc-save');
  btn.disabled = true;
  fb.textContent = '';
  try {
    if (state.mode === 'edit') {
      const a = state.association;
      const body = {};
      if (externalId !== a.external_id) body.external_id = externalId;
      if (folder !== a.folder) body.folder = folder;
      if (so !== a.season_offset) body.season_offset = so;
      if (eo !== a.episode_offset) body.episode_offset = eo;
      if (!Object.keys(body).length) { hideModal('lib-assoc-modal'); return; }
      await api.patch(`/api/library/associations/${a.id}`, body);
    } else {
      await api.post('/api/library/associations', {
        ...state.key, external_id: externalId, folder, title: state.title || null,
        season_offset: so, episode_offset: eo,
      });
    }
    hideModal('lib-assoc-modal');
    showToast(t('ui.lib.saved'), 'success');
    _libReloadViews();
  } catch (e) {
    fb.textContent = errText(e);
  } finally { btn.disabled = false; }
}

function libEdit(id) {
  const a = _libTitleRows.find(x => x.id === id);
  if (a) _libOpenModal({ mode: 'edit', association: a });
}

function libAssociate() {
  if (!_libTitleKey) return;
  const { stamp, title, ...key } = _libTitleKey;
  // The name may have arrived with the metadata after the card was drawn.
  _libOpenModal({ mode: 'create', key, title: (typeof _tp !== 'undefined' && _tp?.name) || title });
}

// Whichever view is on screen reloads; the other refetches when next opened.
function _libReloadViews() {
  const visible = id => document.getElementById(id)?.style.display !== 'none';
  if (visible('page-detail') && _libTitleKey && _tp) libRenderTitleCard(_tp, _libTitleKey.title);
}

registerActions({
  'lib:edit':      d => libEdit(Number(d.id)),
  'lib:associate': () => libAssociate(),
  'lib:preview':   () => libPreview(),
  'lib:save':      () => libSave(),
});
