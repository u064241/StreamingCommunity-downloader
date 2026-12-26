// "Visti di recente": the last titles opened in each source, on the search page.
//
// Kept in this browser only. A title enters when its page has loaded its data
// (loadTitlePage), not on a click, so a page that failed leaves no trace. The
// row asks the source nothing: it is drawn from what was saved here.

const RECENT_MAX = 8;
const _recentKey = source => `sc.recent.${source}`;
let _recentShown = [];

function recentTitles(source) {
  try {
    const list = JSON.parse(localStorage.getItem(_recentKey(source)) || '[]');
    return Array.isArray(list) ? list.filter(i => i && i.id != null && i.name).slice(0, RECENT_MAX) : [];
  } catch (_) { return []; }
}

// The title page's state as a card record. It also seeds the title page when
// the card is opened, and an anime page has no other origin for its plot,
// genres and studio (AnimeUnity has no metadata endpoint). Nothing that expires
// is saved: whether a title is out yet is asked again when it is opened.
function _recentRecord(tp) {
  const meta = tp.meta || {};
  const record = {
    id: tp.id, type: tp.type, source: tp.source, slug: tp.slug || '', name: tp.name,
    poster: tp.poster || null, backdrop: meta.backdrop || null, score: tp.score || null,
    year: tp.year || null,
    // Not for a series: its card date is the latest season's (issue #21).
    release_date: tp.type === 'tv' ? null : tp.releaseDate || null,
  };
  return tp.type !== 'anime' ? record : {
    ...record, media_type: tp.animeType || null, language: tp.animeLanguage || null,
    episodes_count: tp.episodesCount || 0, plot: tp.plot || null, genres: tp.genres || [],
    status: meta.status || null, original_name: meta.original_name || null,
    studio: meta.studio || null, season: meta.season || null,
  };
}

function _saveRecentTitles(source, list) {
  try { localStorage.setItem(_recentKey(source), JSON.stringify(list)); } catch (_) { /* full or denied */ }
}

function forgetRecentTitle(source, id) {
  _saveRecentTitles(source, recentTitles(source).filter(i => String(i.id) !== String(id)));
}

function clearRecentTitles(source) {
  try { localStorage.removeItem(_recentKey(source)); } catch (_) { /* denied */ }
}

function rememberRecentTitle(tp) {
  if (!tp || tp.id == null || !tp.name || !PANEL_SOURCES.includes(tp.source)) return;
  const record = _recentRecord(tp);
  const list = recentTitles(tp.source);
  const known = list.find(i => String(i.id) === String(tp.id));
  // Opened from a pasted link an anime has no details: the saved ones stay.
  if (known) {
    for (const [key, value] of Object.entries(known)) {
      if (!record[key] || (Array.isArray(record[key]) && !record[key].length)) record[key] = value;
    }
  }
  _saveRecentTitles(tp.source, [record, ...list.filter(i => i !== known)].slice(0, RECENT_MAX));
  // Metadata can land after the user already went back: the row was drawn
  // without this title, and nothing else would redraw it until the next visit.
  if (tp.source === currentSource) renderRecentTitles();
}

// On the source's own landing view: not over a search, a catalogue section or
// a RaiPlay genre, where the results are the page.
function renderRecentTitles() {
  const host = document.getElementById('recent-titles');
  if (!host) return;
  const browsing = !!document.getElementById('search-input')?.value?.trim() || !!_catalogSection
    || (currentSource === 'raiplay' && !!_rpGenre);
  _recentShown = browsing ? [] : recentTitles(currentSource);
  host.hidden = !_recentShown.length;
  host._shelfArrowsAbort?.abort();
  host.innerHTML = '';
  if (!_recentShown.length) return;
  host.innerHTML =
    `<div class="shelf-head"><div class="shelf-title">${searchLabel('catalog.recentlyViewed')}</div>` +
      `<button type="button" class="shelf-browse recent-clear" data-action="recent:clear">${searchLabel('catalog.recentClear')}</button></div>` +
    '<div class="shelf-rail-wrap">' +
      `<button class="shelf-arrow shelf-arrow-prev" hidden data-i18n-aria-label="catalog.previous" aria-label="${t('catalog.previous')}">` +
        '<i class="ti ti-chevron-left"></i></button>' +
      '<div class="shelf-rail"></div>' +
      `<button class="shelf-arrow shelf-arrow-next" hidden data-i18n-aria-label="catalog.next" aria-label="${t('catalog.next')}">` +
        '<i class="ti ti-chevron-right"></i></button>' +
    '</div>';
  renderResultCards(_recentShown, host.querySelector('.shelf-rail'), 0, 'shelf-item',
    {action: 'recent:open', removeAction: 'recent:forget', noButtons: true, bare: true, source: currentSource});
  _wireShelfArrows(host);
}

registerActions({
  'recent:open': d => openTitleItem(_recentShown[Number(d.idx)]),
  'recent:forget': d => {
    const item = _recentShown[Number(d.idx)];
    if (item) forgetRecentTitle(currentSource, item.id);
    renderRecentTitles();
  },
  'recent:clear': () => {
    clearRecentTitles(currentSource);
    renderRecentTitles();
  },
});
