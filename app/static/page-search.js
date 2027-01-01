/* StreamingCommunity Web Panel — page-search.js */
//
// The search page: the source selector, the query, the result grid and its
// filters, and the shelves the start page shows with the box empty.

// What a title is, in the source's own word. StreamingCommunity says movie/tv;
// AnimeUnity says Movie/TV/OVA/ONA/Special and keeps it in media_type, beside a
// type that is always "anime". Looked up lower case so one table serves both.
// One colour per kind, so a grid can be read at a glance instead of word by word.
const KIND_BADGES = {
  movie:   {label: 'catalog.movie',     cls: 'bg-blue-lt'},
  tv:      {label: 'catalog.tv', cls: 'bg-green-lt'},
  ova:     {label: 'OVA',      cls: 'bg-purple-lt'},
  ona:     {label: 'ONA',      cls: 'bg-teal-lt'},
  special: {label: 'catalog.special', cls: 'bg-yellow-lt'},
  anime:   {label: 'Anime',    cls: 'bg-purple-lt'},
};
function kindBadge(item) {
  const key = String(item.media_type || item.type || '').toLowerCase();
  // An unrecognised kind is shown as it came, in a neutral colour. Folding it
  // into "TV" is exactly the bug this replaced: every anime, films included,
  // was labelled a TV series. The source's own word first — AnimeUnity has a
  // long tail of them ("TV Short" turns up in a normal search) and its own name
  // for a thing says more than the "anime" every one of its records carries.
  return KIND_BADGES[key] ? {...KIND_BADGES[key], label: t(KIND_BADGES[key].label)} : {label: item.media_type || item.type || '?',
                              cls: 'bg-secondary-lt'};
}

// ── Source selector ────────────────────────────────────────────────────────────

// The panel's own sources, each with its own view. "Tutte le fonti" is gone:
// anything else (an old address or bookmark with src=all, a missing src)
// opens StreamingCommunity, the default.
const PANEL_SOURCES = ['streamingcommunity', 'animeunity', 'raiplay'];
function _panelSource(src) { return PANEL_SOURCES.includes(src) ? src : 'streamingcommunity'; }

function setSource(src) {
  src = _panelSource(src);
  _catalogSection = null;
  _cancelCatalogWork();
  currentSource = src;
  _rpGenre = null;
  if (typeof resetAnimeBrowse === 'function') resetAnimeBrowse();
  document.getElementById('src-sc').classList.toggle('active', src === 'streamingcommunity');
  document.getElementById('src-au').classList.toggle('active', src === 'animeunity');
  document.getElementById('src-rai')?.classList.toggle('active', src === 'raiplay');
  const input = document.getElementById('search-input');
  if (input) input.dataset.i18nPlaceholder = src === 'animeunity' ? 'search.animePlaceholder' : 'search.placeholder';
  if (input) input.placeholder = src === 'animeunity' ? t('search.animePlaceholder') : t('search.placeholder');
  document.getElementById('search-results').innerHTML = '';
  // The kinds are each source's own vocabulary, so a filter does not carry over.
  _searchResults = [];
  _requestStatus = {};
  _searchPage = 1;
  _searchExhausted = false;
  _kindFilter = '';
  _dubOnly = false;
  renderSearchFilters();
  _setMoreVisible(false);
  // Clearing the grid and leaving the query typed is what made the selector
  // read as broken: nothing happened until you typed again.
  _rerunSearch();
  syncHash();
}

// ── Search ─────────────────────────────────────────────────────────────────────

let _searchAbort = null;
let _searchDebounceTimer = null;

function setupSearchDebounce() {
  const input = document.getElementById('search-input');
  if (!input) return;
  input.addEventListener('keydown', event => {
    // Holding Backspace on an empty search field must not bubble into the
    // browser history shortcut and navigate away from the portal.
    if (event.key === 'Backspace' && input.value === '') event.preventDefault();
  });
  input.addEventListener('input', () => {
    _catalogSection = null;
    _cancelCatalogWork();
    clearTimeout(_searchDebounceTimer);
    const q = input.value.trim();
    if (q.length >= 3) {
      _searchDebounceTimer = setTimeout(() => doSearch(), 400);
    } else if (q.length === 0) {
      // Only on empty, never on one or two characters: that is somebody on
      // their way to a three-letter query, and swapping the page out from
      // under them is worse than a blank pause.
      _searchDebounceTimer = setTimeout(() => showStartPage(), 200);
    }
  });
}

function _showSearchSkeletons() {
  const container = document.getElementById('search-results');
  container.innerHTML = '';
  for (let i = 0; i < 6; i++) {
    const col = document.createElement('div');
    col.className = 'col-6 col-sm-4 col-md-3 col-lg-2';
    col.innerHTML = '<div class="skeleton skeleton-card"></div>';
    container.appendChild(col);
  }
}

// ── Result filters and paging ─────────────────────────────────────────────────

let _searchPage = 1;
let _searchExhausted = false;
let _loadingMore = false;
let _kindFilter = '';   // '' | movie | tv | ova | ona | special
let _dubOnly = false;

// The server keeps its request budget as a safety brake, but that internal
// state must not paint a loud pink operational error into the catalogue.
function _quietSourceLimit(message) {
  return /budget .*richieste alla sorgente|source request budget|sorgente in pausa/i.test(String(message || ''));
}

// Each source classifies its catalogue in its own vocabulary, so the chips are
// rebuilt when the source changes rather than offering one of them a filter the
// other cannot answer.
const KIND_FILTERS = {
  all: [['', 'catalog.all'], ['movie', 'catalog.movie'], ['tv', 'catalog.tv']],
  streamingcommunity: [['', 'catalog.all'], ['movie', 'catalog.movie'], ['tv', 'catalog.tv']],
  animeunity: [['', 'catalog.all'], ['movie', 'catalog.movie'], ['tv', 'catalog.tv'],
               ['ova', 'OVA'], ['ona', 'ONA'], ['special', 'catalog.specials']],
  // Metadata only, and its search does not tell film from series: no filter.
  raiplay: [['', 'catalog.all']],
};

// Sources with a download engine. The others (RaiPlay) are browsed only: no
// request statuses, no domain, and their cards open read-only.
const DOWNLOAD_SOURCES = ['streamingcommunity', 'animeunity'];
// Whether the source needs the StreamingCommunity domain to be configured.
function _sourceNeedsDomain(src) { return src === 'streamingcommunity'; }

function renderSearchFilters() {
  const bar = document.getElementById('search-filters');
  if (!bar) return;
  const calendar = currentSource === 'animeunity' && typeof animeCalendarActive === 'function' && animeCalendarActive();
  const chips = (calendar ? [] : KIND_FILTERS[currentSource] || []).map(([value, label]) =>
    `<button class="source-btn${value === _kindFilter ? ' active' : ''}" ` +
    `aria-pressed="${value === _kindFilter}" data-action="search:kind" data-kind="${value}">${t(label)}</button>`).join('');
  // AnimeUnity keeps an Italian dub as a record of its own, so this is a real
  // filter there and meaningless on the other source.
  const dub = currentSource === 'animeunity'
    ? `<button class="source-btn${_dubOnly ? ' active' : ''}" aria-pressed="${_dubOnly}" data-action="search:dub" data-on="${_dubOnly ? '0' : '1'}">` +
      `<i class="ti ti-microphone"></i>${searchLabel('catalog.dubbed')}</button>`
    : '';
  bar.innerHTML = chips + dub;
  if (typeof renderAnimeNavigation === 'function') renderAnimeNavigation();
}

function setKindFilter(kind) {
  if (kind === _kindFilter) return;
  _kindFilter = kind;
  renderSearchFilters();
  _afterFilterChange();
}

function setDubOnly(on) {
  _dubOnly = !!on;
  renderSearchFilters();
  _afterFilterChange();
}

function _rerunSearch() {
  if (_catalogSection) { doSearch(); return; }
  const input = document.getElementById('search-input');
  if (input && input.value.trim()) doSearch();
  else showStartPage();
}

// With a query the filter belongs to the source, or paging and filtering stop
// composing: a page of sixty narrowed to four in the browser would page through
// a window that has already been narrowed. On the rails there is nothing to
// page, so it is applied where the cards already are.
function _afterFilterChange() {
  if (currentSource === 'animeunity' && typeof animeFilterChanged === 'function') return animeFilterChanged();
  syncHash();
  const input = document.getElementById('search-input');
  if (_catalogSection || (input && input.value.trim())) doSearch();
  else applyClientFilter();
}

// A plain object for api.url, which drops undefined and keeps ''. That
// distinction matters here: an empty media_type must be *absent*, not sent
// blank, so the optional filters resolve to undefined rather than ''.
function _searchParams(q, page) {
  return {
    q, source: currentSource, page: String(page),
    // RaiPlay has no type filter and answers 422 for one.
    media_type: (currentSource !== 'raiplay' && _kindFilter) || undefined,
    // Sent only where it means something; the other source answers 422 for it.
    dubbed: (_dubOnly && currentSource === 'animeunity') ? 'true' : undefined,
  };
}

function _setMoreVisible(on) {
  const wrap = document.getElementById('search-more');
  if (wrap) wrap.style.display = on ? '' : 'none';
}

// The URL a card can load for one artwork value. Absolute URLs are used as
// they are. AnimeUnity sends only absolute URLs (img.animeunity.cx), so an
// anime value that is not absolute is unusable: /api/image would ask the
// StreamingCommunity host for it and a root-relative path would hit the panel.
// Other sources keep their bare file names (/api/image) and local paths.
function cardArtworkUrl(value, item) {
  if (!value || typeof value !== 'string') return '';
  if (/^https?:\/\//i.test(value) || value.startsWith('//')) return value;
  if (item && (item.type === 'anime' || item.source === 'animeunity')) return '';
  return value.startsWith('/') ? value : imageUrl(value);
}

// The card's own actions, shared by the card and its hover preview so both
// dispatch the same data-action with the same data. Watch opens the source's
// own player page in the browser (StreamingCommunity and RaiPlay cards only).
// RaiPlay: Guarda opens the title's public page on www.raiplay.it, the
// address the catalogue already gave (page_url). Nothing else is resolved.
function _cardWatchAttrs(item, source) {
  // One rule for every card, rail and zoom: whatever shows the orange
  // "In arrivo" banner has no Riproduci (the source's watch page is a 404).
  // A series with no season out ("0 stagioni") is the same case, even when
  // the date lookup did not flag it and so it has no banner.
  if (isUpcomingItem(item) || (item.type === 'tv' && item.seasons_count === 0)) return null;
  if (source === 'streamingcommunity' && item.id != null) {
    return {action: 'search:watch', 'title-id': String(item.id)};
  }
  const raiPage = source === 'raiplay' ? raiPlayPageUrl(item) : null;
  return raiPage ? {action: 'search:watchPage', url: raiPage} : null;
}

// Download from the card: a film, or a whole series (every season, as "Scarica
// serie" on its title page; a single season or episode is chosen there). Not a
// title not out yet, nor a series with no season out: nothing to fetch. A new
// season still to come does not hide the aired ones. idx finds the item.
// action: the handler that reads the index. A page with its own card list
// (the archive) names its own, so the index never reaches _searchResults.
function _cardDownloadAttrs(item, idx, source, action = 'search:download') {
  // RaiPlay: a film downloads from the card, as on StreamingCommunity. A series
  // opens its title page, where the season or episodes are chosen: which part
  // is downloadable is only known there.
  if (source === 'raiplay') {
    if (item.coming_soon) return null;
    if (item.type === 'movie') return raiPlayPageUrl(item) ? {action, idx: String(idx)} : null;
    return action === 'search:download' ? {action: 'search:open', idx: String(idx)} : null;
  }
  if (item.coming_soon || source !== 'streamingcommunity' || item.id == null) return null;
  if (item.type === 'movie') return {action, idx: String(idx)};
  if (item.type !== 'tv' || !(item.seasons_count > 0)) return null;
  // A series with a season still to come: its aired episodes can be fetched,
  // but the card does not queue everything. The button opens the title page,
  // where a season, part of one or a single episode is chosen, as on every card.
  if (isUpcomingItem(item)) return action === 'search:download' ? {action: 'search:open', idx: String(idx)} : null;
  return {action, idx: String(idx)};
}

function _cardButtonHtml(attrs, cls, icon, label, extra = '') {
  if (!attrs) return '';
  const data = Object.entries(attrs)
    .map(([key, value]) => ` data-${key}="${escapeHtml(value)}"`).join('');
  return `<button type="button" class="${cls}"${data}${extra} title="${label}" aria-label="${label}"><i class="ti ${icon}"></i></button>`;
}

// Cards are rendered from a base index rather than from the array, so a page
// appended later indexes into the same flat _searchResults and card n keeps
// pointing at title n forever.
//
// options.action / options.noPreview: another page's own card list (the
// archive), whose indices are not into _searchResults.
// options.ranked: the source's "Top 10 di oggi" shelf. Each card carries its
// position as a large outlined number behind the artwork, as on the original.
// options.portrait: a vertical 2:3 poster instead of the 16:9 backdrop (the
// backdrop is kept for the hover preview). options.bare: nothing under the
// card, as on the source's rows; title, kind, year, score and the "In arrivo"
// banner sit on the artwork instead (the same facts as a grid card).
// options.label: an i18n key shown as a strip at the foot of the artwork.
// options.noButtons: the card only opens its title, no Riproduci or Scarica.
// options.removeAction: a corner X on the artwork (recents), data-idx = card n;
// it lives inside the card, so it zooms and clips with the artwork.
function renderResultCards(items, container, baseIndex,
                           wrapperClass = 'col-6 col-sm-4 col-md-3 col-lg-2',
                           options = {}) {
  const ranked = !!(options && options.ranked);
  const portrait = !!(options && options.portrait);
  const bare = !!(options && options.bare);
  const label = (options && options.label) || '';
  items.forEach((item, i) => {
    // Old search snapshots may predate server-side availability checks.
    const idx = Number.isInteger(item._searchIndex) ? item._searchIndex : baseIndex + i;
    const isMovie = item.type === 'movie';
    const kind = kindBadge(item);
    // cardYear: also the premiere year filled in for a row whose only date
    // was the source's 1970 placeholder (search.fill_placeholder_years).
    const year = cardYear(item);
    const score = item.score ? parseFloat(item.score).toFixed(1) : null;
    // Wide dashboard cards should prefer the source backdrop. A vertical
    // poster inside a 16:9 frame is forced through object-fit:cover and loses
    // too much artwork; the poster remains the fallback for sources without a
    // backdrop (and for the compact result views).
    const backdropUrl = cardArtworkUrl(item.backdrop, item);
    const mainPosterUrl = cardArtworkUrl(item.poster, item);
    // fillUrl is the artwork that fills the frame (cover): the backdrop in a
    // 16:9 card, the vertical poster in a portrait one.
    const fillUrl = portrait ? mainPosterUrl : backdropUrl;
    const otherUrl = portrait ? backdropUrl : mainPosterUrl;
    const hasBackdrop = !!fillUrl;
    const posterUrl = fillUrl || otherUrl;
    // An artwork that fails to load gives way to the other one (posterError).
    const fallbackAttr = hasBackdrop && otherUrl && otherUrl !== fillUrl
      ? ` data-fallback="${escapeHtml(otherUrl)}"` : '';
    const wideAttr = portrait && backdropUrl ? ` data-wide="${escapeHtml(backdropUrl)}"` : '';
    const card = document.createElement('div');
    card.className = [wrapperClass, ranked && 'shelf-item-ranked', portrait && 'shelf-item-portrait']
      .filter(Boolean).join(' ');
    card.dataset.idx = String(idx);
    const rankHtml = ranked
      ? `<span class="rank-number" aria-hidden="true">${escapeHtml(String(i + 1))}</span>`
      : '';
    const posterHtml = posterUrl
      ? `${!hasBackdrop ? `<img class="poster-backdrop" src="${escapeHtml(posterUrl)}" alt="" aria-hidden="true" loading="lazy" onerror="this.remove()">` : ''}<img class="poster-main" src="${escapeHtml(posterUrl)}"${fallbackAttr}${wideAttr} alt="" loading="lazy" onerror="posterError(this)">`
      : '';
    // Movie cards carry no status ribbon: a movie can be requested again
    // freely (denied/failed/cancelled never block it), so a "richiesto" chip
    // would just read as blocked when it is not. TV and anime keep it — their
    // status is read from the grouped request rows anyway, not per-title.
    const ribbonHtml = isMovie
      ? ''
      : `<div class="status-ribbon" data-ribbon-for="${escapeHtml(String(item.id))}"></div>`;
    // Watch opens the source's own player page in the browser (StreamingCommunity
    // and RaiPlay cards only); the button sits inside the card, and the
    // click dispatch takes the nearest data-action, so the card does not open.
    // The card's source when it carries one (a related title, a cached
    // result), otherwise the page's.
    const cardSource = options?.source || item.source || currentSource;
    card.dataset.source = String(cardSource || '');
    const watchHtml = _cardButtonHtml(options?.noButtons ? null : _cardWatchAttrs(item, cardSource), 'card-watch', 'ti-player-play', t('ui.card.watch'));
    const downloadHtml = _cardButtonHtml(options?.noButtons ? null : _cardDownloadAttrs(item, idx, cardSource, options?.downloadAction || 'search:download'), 'card-download', 'ti-download', t('title.download'));
    card.innerHTML = `${rankHtml}
      <div class="result-card" ${options?.action ? `data-action="${escapeHtml(options.action)}"` : 'data-action="search:open"'} data-idx="${idx}"
           role="button" tabindex="0" aria-label="${escapeHtml(t('ui.search.openItem', {name: item.name}))}">
        <div class="poster-wrap ${portrait ? 'is-portrait ' : ''}${hasBackdrop ? 'has-backdrop' : 'poster-fallback'}${label ? ' has-label' : ''}">
          ${posterHtml}
          <div class="poster-noimg" style="${posterUrl?'display:none':''}">&#127916;</div>
          <div class="poster-overlay"></div>
          ${label ? `<div class="poster-label">${searchLabel(label)}</div>` : ''}
          ${bare ? `<div class="poster-title" title="${escapeHtml(item.name)}"><span class="poster-title-name">${escapeHtml(item.name)}</span><span class="poster-title-meta">${escapeHtml([kind.label, year, score && `★ ${score}`].filter(Boolean).join(' · '))}</span>${upcomingBannerHtml(item, 'badge poster-title-upcoming')}</div>` : ''}
          ${ribbonHtml}
          <div class="poster-play"><i class="ti ti-player-play-filled" style="font-size:var(--fs-xl)"></i></div>
          ${watchHtml}${downloadHtml}
          ${options?.removeAction ? _cardButtonHtml({action: options.removeAction, idx: String(i)}, 'recent-remove', 'ti-x', t('catalog.recentRemove')) : ''}
        </div>
        ${bare ? '' : `<div class="card-meta">
          <div class="card-title-text" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</div>
          <div class="card-badges">
            <span class="badge ${kind.cls}">${searchLabel(KIND_BADGES[String(item.media_type || item.type || '').toLowerCase()]?.label, kind.label)}</span>
            ${upcomingBannerHtml(item)}
            ${score?`<span class="badge bg-yellow-lt">★ ${score}</span>`:''}
            ${year?`<span style="font-size:var(--fs-2xs);color:var(--text-muted)">${year}</span>`:''}
          </div>
        </div>`}
      </div>`;
    container.appendChild(card);
    // Do not hydrate every card during render: that creates a burst of
    // metadata requests and can trigger the source's anti-bot protection.
    // Artwork hydration remains lazy, on the single card the user visits.
  });
}

// A source may return an artwork URL that later expires or responds with 404.
// Keep the card layout intact and show the same intentional placeholder used
// when the source supplied no artwork at all.
function posterError(image) {
  if (!image) return;
  const wrap = image.closest('.poster-wrap');
  const fallback = image.dataset && image.dataset.fallback;
  if (fallback) {
    delete image.dataset.fallback;
    wrap?.classList.remove('has-backdrop');
    wrap?.classList.add('poster-fallback');
    image.src = fallback;
    return;
  }
  image.remove();
  wrap?.querySelector('.poster-backdrop')?.remove();
  const placeholder = wrap?.querySelector('.poster-noimg');
  if (placeholder) placeholder.style.display = 'flex';
  wrap?.classList.add('poster-fallback');
}

// Hover: the zoom is pure CSS (pages.css, .result-card:hover), so it starts on
// the very frame the pointer arrives. Nothing here reads the layout or writes a
// style: measuring the card and setting its origin on pointerover forced a
// synchronous layout and a style change in the same frame, and the zoom waited
// for it. A rail card at a visible edge already carries its origin class
// (_wireShelfArrows, markEdges); a grid card keeps the centre origin.
// No trailer, no metadata request on hover. Guarded so the file also loads
// under a minimal DOM (the Node tests in tests/*.cjs give `document` no
// addEventListener); a browser always has it, so nothing changes there.
function _onCardPointerOver(event) {
  const card = event.target.closest?.('.result-card');
  if (!card || card.contains(event.relatedTarget)) return;
  // The same hover may open the larger preview (start page rails only).
  _onCardPreviewOver(event);
}

if (typeof document.addEventListener === 'function') {
  document.addEventListener('pointerover', _onCardPointerOver);
}

// ── Hover preview on the start page rails ───────────────────────────────────
// A mouse resting on a rail card opens a larger panel over it: the artwork the
// card already shows, the title, the card's own buttons and one line of facts.
// Mouse only: a keyboard keeps the card's own buttons (focus-within), a touch
// screen has no hover. Built from the search/home payload alone, never from a
// request: one request per hovered card is the kind of burst the source's
// anti-bot protection reacts to. One panel for the page, created on the first
// hover and reused, so rendering a rail adds nothing.
const CARD_PREVIEW_MEDIA = '(hover: hover) and (pointer: fine)';
const CARD_PREVIEW_DELAY = 380;   // a mouse crossing the rail opens nothing
const CARD_PREVIEW_GROWTH = 1.5;  // panel width over card width
let _cardPreviewEl = null;
let _cardPreviewCard = null;      // the card the panel is open (or pending) for
let _cardPreviewTimer = 0;
// After a rail or the page scrolls under a resting mouse, nothing opens until
// the mouse itself moves: the cards gliding under it are not a hover.
let _cardPreviewHold = null;
let _cardPreviewPointer = {x: 0, y: 0};
// The card the mouse came back to from its own panel: it stays shut until left.
let _cardPreviewQuiet = null;

// The facts line, from payload fields only. Genres only when the payload
// already carries them (AnimeUnity rows do; StreamingCommunity's do not, and
// they are not fetched for a hover).
// Year of a card: release date when the source gives one, else the bare year
// a RaiPlay home card carries (its details, not a date).
function cardYear(item) {
  const y = itemYear(item) || String(item?.year || '');
  return /^\d{4}$/.test(y.slice(0, 4)) ? y.slice(0, 4) : null;
}

function _cardPreviewFacts(item) {
  const n = parseFloat(item?.score);
  const date = String(item?.release_date || item?.last_air_date || item?.year || '');
  const count = Number(item?.seasons_count);
  const age = parseInt(item?.age, 10);
  const genres = Array.isArray(item?.genres)
    ? item.genres.map(g => (typeof g === 'string' ? g : g?.name)).filter(Boolean).slice(0, 3)
    : [];
  return {
    score: Number.isFinite(n) && n > 0 ? n.toFixed(1) : null,
    year: /^\d{4}/.test(date) ? date.slice(0, 4) : null,
    seasons: item?.type !== 'movie' && Number.isInteger(count) && count > 0
      ? t('title.seasonCount', {count}) : null,
    age: Number.isInteger(age) && age > 0 ? `${age}+` : null,
    genres,
  };
}

function _cardPreviewMarkup(card) {
  const idx = Number(card.dataset?.idx);
  const item = _searchResults[idx];
  if (!item) return '';
  const holder = card.closest?.('.shelf-item');
  const source = holder?.dataset?.source || item.source || currentSource;
  // A portrait card keeps its landscape backdrop for the 16:9 panel.
  const image = card.querySelector?.('.poster-main');
  const wide = image?.getAttribute('data-wide') || '';
  const art = wide || image?.getAttribute('src') || '';
  const cover = !!wide || !!card.querySelector?.('.poster-wrap.has-backdrop');
  const facts = _cardPreviewFacts(item);
  const off = ' tabindex="-1"';
  const buttons =
    _cardButtonHtml(_cardWatchAttrs(item, source), 'cp-btn cp-btn-play', 'ti-player-play-filled', t('ui.card.watch'), off) +
    _cardButtonHtml(_cardDownloadAttrs(item, idx, source), 'cp-btn', 'ti-download', t('title.download'), off) +
    `<span class="cp-spacer"></span>` +
    _cardButtonHtml({action: card.getAttribute('data-action') || 'search:open', idx: String(idx)},
      'cp-btn', 'ti-chevron-down', t('ui.search.openCard'), off);
  const line = [kindBadge(item).label, facts.year, facts.seasons].filter(Boolean).map(escapeHtml);
  // A title not out yet: the release date, as on the card's badge.
  const upcoming = upcomingBannerHtml(item, 'cp-upcoming');
  // The panel repeats the title, then the facts; the "Aggiunto di recente"
  // strip stays on the artwork.
  const label = card.querySelector?.('.poster-label');
  return `<div class="cp-art${cover ? ' is-cover' : ''}">` +
      (art ? `<img src="${escapeHtml(art)}" alt="">` : '') +
      (label ? label.outerHTML : '') + '</div>' +
    '<div class="cp-body">' +
      `<div class="cp-title" title="${escapeHtml(item.name || '')}">${escapeHtml(item.name || '')}</div>` +
      `<div class="cp-actions">${buttons}</div>` +
      '<div class="cp-facts">' +
        upcoming +
        (facts.score ? `<span class="cp-score">${escapeHtml(t('title.ratingValue', {score: facts.score}))}</span>` : '') +
        line.map(text => `<span>${text}</span>`).join('') +
        (facts.age ? `<span class="cp-age">${escapeHtml(facts.age)}</span>` : '') +
      '</div>' +
      (facts.genres.length
        ? `<div class="cp-genres">${facts.genres.map(g => `<span>${escapeHtml(g)}</span>`).join('')}</div>` : '') +
    '</div>';
}

function _cardPreviewAllowed(event) {
  if (event?.pointerType && event.pointerType !== 'mouse') return false;
  return !!window.matchMedia?.(CARD_PREVIEW_MEDIA)?.matches;
}

function _closeCardPreview() {
  clearTimeout(_cardPreviewTimer);
  _cardPreviewTimer = 0;
  _cardPreviewCard = null;
  if (_cardPreviewEl) {
    _cardPreviewEl.classList.remove('is-open');
    _cardPreviewEl.hidden = true;
  }
}

function _cardPreviewElement() {
  if (_cardPreviewEl) return _cardPreviewEl;
  const el = document.createElement('div');
  el.className = 'card-preview';
  el.hidden = true;
  // Mouse only, and a copy of the card: assistive technology reads the card.
  el.setAttribute('aria-hidden', 'true');
  el.addEventListener('pointerleave', event => {
    const card = _cardPreviewCard;
    if (card && card.contains(event.relatedTarget)) _cardPreviewQuiet = card;
    _closeCardPreview();
  });
  // The click goes to the document's data-action dispatch first (the panel and
  // its buttons carry the card's actions), then the panel closes.
  el.addEventListener('click', () => setTimeout(_closeCardPreview, 0));
  _cardPreviewEl = el;
  return el;
}

// Over the card, inside its rail (so it never reaches the arrows in the
// gutters) and inside the visible page.
function _placeCardPreview(el, card) {
  const wrap = card.closest('.shelf-rail-wrap');
  const rail = card.closest('.shelf-rail');
  const holder = card.closest('.shelf-item') || card;
  const wrapBox = wrap.getBoundingClientRect();
  const railBox = rail.getBoundingClientRect();
  const holderBox = holder.getBoundingClientRect();
  // Measured on the untransformed holder: the card itself is mid hover zoom.
  const cardWidth = card.offsetWidth;
  const cardLeft = holderBox.right - cardWidth;
  const artHeight = card.querySelector('.poster-wrap')?.offsetHeight || cardWidth * 9 / 16;
  // A portrait card is narrower than it is tall: its height is the 16:9
  // card width, so the panel keeps the size it has on the other rails.
  const width = Math.min(Math.round(Math.max(cardWidth, artHeight) * CARD_PREVIEW_GROWTH),
    Math.floor(railBox.width));
  const left = Math.max(railBox.left, Math.min(railBox.right - width,
    cardLeft + cardWidth / 2 - width / 2));
  el.style.width = `${width}px`;
  const height = el.offsetHeight;
  const viewBottom = window.innerHeight || (holderBox.top + height + 8);
  let top = holderBox.top - (width * 9 / 16 - artHeight) / 2;
  top = Math.max(8, Math.min(viewBottom - 8 - height, top));
  el.style.left = `${Math.round(left - wrapBox.left)}px`;
  el.style.top = `${Math.round(top - wrapBox.top)}px`;
}

function _openCardPreview(card) {
  if (!card?.isConnected) return;
  const wrap = card.closest('.shelf-rail-wrap');
  const markup = _cardPreviewMarkup(card);
  if (!wrap || !markup) return;
  const el = _cardPreviewElement();
  el.innerHTML = markup;
  el.setAttribute('data-action', card.getAttribute('data-action') || 'search:open');
  el.dataset.idx = card.dataset.idx;
  if (el.parentNode !== wrap) wrap.appendChild(el);
  el.hidden = false;
  _placeCardPreview(el, card);
  el.classList.add('is-open');
  _cardPreviewCard = card;
}

function _onCardPreviewOver(event) {
  const card = event.target?.closest?.('#home-shelves .shelf-rail .result-card');
  if (!card || card.contains(event.relatedTarget)) return;
  if (card === _cardPreviewCard || card === _cardPreviewQuiet) return;
  if (!_cardPreviewAllowed(event)) return;
  _closeCardPreview();
  _cardPreviewCard = card;
  _cardPreviewTimer = setTimeout(() => {
    _cardPreviewTimer = 0;
    if (_cardPreviewCard !== card) return;
    if (_cardPreviewHold || !card.matches?.(':hover')
        || card.closest('.shelf-rail')?.classList.contains('is-gliding')) {
      _cardPreviewCard = null;
      return;
    }
    _openCardPreview(card);
  }, CARD_PREVIEW_DELAY);
}

function _onCardPreviewOut(event) {
  const card = event.target?.closest?.('#home-shelves .shelf-rail .result-card');
  if (!card || card.contains(event.relatedTarget)) return;
  if (card === _cardPreviewQuiet) _cardPreviewQuiet = null;
  // Into its own open panel: the panel takes over (it closes on leave).
  if (_cardPreviewEl && !_cardPreviewEl.hidden && _cardPreviewEl.contains(event.relatedTarget)) return;
  if (card === _cardPreviewCard) _closeCardPreview();
}

function _holdCardPreview() {
  _closeCardPreview();
  _cardPreviewHold = {..._cardPreviewPointer};
}

if (typeof document.addEventListener === 'function') {
  // pointerover: _onCardPointerOver above calls _onCardPreviewOver.
  document.addEventListener('pointerout', _onCardPreviewOut);
  document.addEventListener('pointermove', event => {
    _cardPreviewPointer = {x: event.clientX, y: event.clientY};
    const hold = _cardPreviewHold;
    if (hold && Math.abs(event.clientX - hold.x) + Math.abs(event.clientY - hold.y) > 4) {
      _cardPreviewHold = null;
    }
  }, {passive: true});
  // An arrow press, a rail scroll or a page scroll: shut, and stay shut until
  // the mouse moves (see _cardPreviewHold).
  document.addEventListener('pointerdown', event => {
    if (event.target?.closest?.('.shelf-arrow')) _holdCardPreview();
  });
  document.addEventListener('scroll', event => {
    if (_cardPreviewCard || _cardPreviewTimer || event.target?.classList?.contains('shelf-rail')) {
      _holdCardPreview();
    }
  }, {capture: true, passive: true});
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && _cardPreviewCard) _closeCardPreview();
  });
  window.addEventListener('resize', _closeCardPreview);
}

async function doSearch(options) {
  if (currentSource === 'animeunity' && typeof searchAnimeArchive === 'function') return searchAnimeArchive();
  if (_catalogSection) return loadCatalog(!!options?.append);
  _cancelCatalogWork();
  const generation = _catalogGeneration;
  const source = currentSource;
  const append = !!(options && options.append);
  const q = document.getElementById('search-input').value.trim();
  if (!q) return;
  // The boot no longer blocks routing on the domain, so a search restored
  // from the address can start before it is known. Asking costs nothing once
  // it is: ensureDomain() shares the one request.
  if (_sourceNeedsDomain(currentSource)) {
    await ensureDomain();
    if (generation !== _catalogGeneration || source !== currentSource) return;
    if (!currentDomain) { openSettings(); return; }
  }
  if (append && (_loadingMore || _searchExhausted)) return;

  if (!append) {
    // Only a fresh search cancels what is in flight. A load-more must not abort
    // itself, and must not be aborted by the debounce still pending from the
    // last keystroke.
    if (_searchAbort) _searchAbort.abort();
    _searchAbort = new AbortController();
    _searchPage = 1;
    _searchExhausted = false;
    _searchResults = [];
    _requestStatus = {};
    _setStartPageVisible(false);
  }

  const container = document.getElementById('search-results');
  const btn = document.getElementById('search-btn');
  const moreBtn = document.getElementById('search-more-btn');
  const moreLabel = moreBtn ? moreBtn.innerHTML : '';
  if (append) {
    _loadingMore = true;
    if (moreBtn) {
      moreBtn.disabled = true;
      moreBtn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>${searchLabel('search.loading')}`;
    }
  } else {
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner-border spinner-border-sm me-1"></span>${searchLabel('search.button')}`;
    _showSearchSkeletons();
    _setMoreVisible(false);
  }

  try {
    let results;
    let stamp = null;
    try {
      const onHeaders = h => { stamp = _cacheStamp(h); };
      results = await api.get('/api/search', _searchParams(q, _searchPage),
                              append ? {onHeaders} : {signal: _searchAbort.signal, onHeaders});
    } catch (e) {
      if (generation !== _catalogGeneration || source !== currentSource) return;
      if (e.name === 'AbortError') throw e;   // handled by the catch below
      const detail = errText(e);
      if (append) { if (!_quietSourceLimit(detail)) showToast(escapeHtml(detail), 'danger'); }
      else container.innerHTML = _quietSourceLimit(detail) ? '' : `<div class="col-12"><div class="alert alert-danger">${escapeHtml(detail)}</div></div>`;
      return;
    }
    if (generation !== _catalogGeneration || source !== currentSource) return;
    if (!append) {
      container.innerHTML = '';
      if (stamp && results.length) container.insertAdjacentHTML('beforeend', _cacheStampMarkup(stamp, 'col-12'));
    }

    renderResultCards(results, container, _searchResults.length);
    _searchResults = _searchResults.concat(results);
    syncHash();

    // A filtered page coming back empty means "none of that kind here", not
    // "no more results". StreamingCommunity has no filter of its own, so the
    // panel applies one per page, and the source groups its results by kind:
    // measured, a query whose first page is sixty series has its films on a
    // later one. AnimeUnity filters at the source, where the offset walks the
    // filtered catalogue, so there an empty page really is the end.
    const filterIsPerPage = currentSource !== 'animeunity' && !!_kindFilter;
    _searchExhausted = !results.length && !filterIsPerPage;

    if (!_searchResults.length) {
      container.innerHTML = `<div class="col-12"><p class="text-muted">${searchLabel('search.empty')}</p></div>`;
    } else if (append && !results.length) {
      showToast(t('search.noMore'), 'info');
    }
    _setMoreVisible(!_searchExhausted);

    loadRequestStatuses(results.filter(r => r.type !== 'movie').map(r => String(r.id)));
  } catch(e) {
    if (generation !== _catalogGeneration || source !== currentSource) return;
    if (e.name === 'AbortError') return; // cancelled by new search
    if (append) showToast(t('search.networkError'), 'danger');
    else container.innerHTML=`<div class="col-12"><div class="alert alert-danger">${t('common.error')}: ${escapeHtml(e.message)}</div></div>`;
  } finally {
    if (generation === _catalogGeneration && source === currentSource && append) {
      _loadingMore = false;
      if (moreBtn) { moreBtn.disabled = false; moreBtn.innerHTML = moreLabel; scLanguage.localize(moreBtn); }
    } else if (generation === _catalogGeneration && source === currentSource) {
      btn.disabled=false; btn.innerHTML=`<i class="ti ti-search me-1"></i>${searchLabel('search.button')}`;
    }
  }
}

async function loadMoreResults() {
  if (_loadingMore || _searchExhausted) return;
  if (!_catalogSection) _searchPage += 1;
  await doSearch({append: true});
}

// ── Start page ────────────────────────────────────────────────────────────────
//
// With nothing typed, the source's own front page: what is trending, what was
// added lately, today's top ten, the latest anime episodes. It is decoration, so
// it degrades to a bare search box rather than to an error banner — a red box
// where a carousel was is worse than no carousel.

let _homeAbort = null;
const _homeCache = {};   // source -> shelves, for a switch back and forth
// RaiPlay: the genre whose shelves the start page shows (null = the front page).
let _rpGenre = null;
function _homeKey() {
  return `${currentSource}:${currentDomain || ''}` + (currentSource === 'raiplay' && _rpGenre ? `:g:${_rpGenre.id}` : '');
}

// When an answer came from the panel's own cache (X-Cache: HIT), how old it is:
// the server keeps the source's pages for a while to stay polite to it, and
// says so rather than passing them off as live.
function _cacheStamp(headers) {
  if (!headers || headers.get('X-Cache') !== 'HIT') return null;
  const at = Number(headers.get('X-Cache-Updated'));
  return at ? {at: at * 1000, stale: headers.get('X-Stale') || ''} : null;
}

function _cacheStampMarkup(stamp, extraClass = '') {
  if (!stamp) return '';
  const hhmm = new Date(stamp.at).toLocaleTimeString('it-IT', {hour: '2-digit', minute: '2-digit'});
  const why = stamp.stale === 'backoff' || stamp.stale === 'budget'
    ? ` title="${escapeHtml(t('ui.search.sourcePausedCopy'))}"` : '';
  return `<div class="${extraClass} small text-muted source-updated"${why}>` +
    `<i class="ti ti-clock me-1" aria-hidden="true"></i>${escapeHtml(t('ui.search.updatedAt', {time: hhmm}))}</div>`;
}

function _setStartPageVisible(on) {
  const shelves = document.getElementById('home-shelves');
  const results = document.getElementById('search-results');
  const hero = document.getElementById('search-hero');
  if (hero) hero.style.display = on ? '' : 'none';
  if (shelves) shelves.style.display = on ? '' : 'none';
  if (results) results.style.display = on ? 'none' : '';
  if (on) _setMoreVisible(false);
  if (typeof renderRecentTitles === 'function') renderRecentTitles();
}

// What happens on arriving at the search page, from the nav or from a link.
//
// With an empty box it is the start page. With a query it is that query's
// results — but only when there are none on screen, so coming back to the tab
// after a look at Download does not silently re-run the search you already
// have.
let _searchResuming = false;   // the page is being shown again as it was left

function searchPageEnter() {
  if (_searchResuming) {
    _searchResuming = false;
    if (typeof renderRecentTitles === 'function') renderRecentTitles();
    _syncShelfArrows();
    // What was requested or downloaded from the title page shows on its card.
    const ids = [...new Set(_searchResults.filter(i => i.type !== 'movie').map(i => String(i.id)))];
    for (let i = 0; i < ids.length; i += 100) loadRequestStatuses(ids.slice(i, i + 100));
    return;
  }
  renderSearchFilters();
  if (currentSource === 'animeunity' && typeof enterAnimeBrowse === 'function' && enterAnimeBrowse()) return;
  if (_catalogSection) { doSearch(); return; }
  const input = document.getElementById('search-input');
  if (!input || !input.value.trim()) { showStartPage(); return; }
  if (!_searchResults.length) doSearch();
  else _setStartPageVisible(false);
}


function _shelfSkeletons() {
  const card = '<div class="shelf-item"><div class="skeleton skeleton-card"></div></div>';
  return ('<div class="shelf"><div class="shelf-rail">' + card.repeat(8) + '</div></div>').repeat(2);
}

async function showStartPage() {
  if (currentSource === 'animeunity' && typeof enterAnimeBrowse === 'function' && enterAnimeBrowse()) return;
  _catalogSection = null;
  _cancelCatalogWork();
  const homeGeneration = _catalogGeneration;
  if (_searchAbort) _searchAbort.abort();
  const host = document.getElementById('home-shelves');
  if (!host) return;
  if (_sourceNeedsDomain(currentSource)) {
    await ensureDomain();
    if (homeGeneration !== _catalogGeneration) return;
    if (!currentDomain) { _setStartPageVisible(false); return; }
  }

  _setStartPageVisible(true);
  const cacheKey = _homeKey();
  const cached = _homeCache[cacheKey];
  if (cached && cached.expires > Date.now()) {
    renderShelves(); renderHomeExtras(cached); return;
  }

  if (_homeAbort) _homeAbort.abort();
  _homeAbort = new AbortController();
  const source = currentSource;
  const genre = currentSource === 'raiplay' && _rpGenre ? _rpGenre.id : null;
  _unwireShelfArrows(host);
  host.innerHTML = _shelfSkeletons();
  try {
    // A 409 with no domain configured throws like any other refusal, and
    // lands in the catch below, which leaves the same bare search box.
    let stamp = null;
    const body = await api.get('/api/home', genre ? {source, genre} : {source}, {signal: _homeAbort.signal,
                                                       onHeaders: h => { stamp = _cacheStamp(h); }});
    if (homeGeneration !== _catalogGeneration || _homeKey() !== cacheKey || _catalogSection || document.getElementById('search-input')?.value.trim()) return;
    if (source === 'animeunity' && !body.shelves?.length) throw new Error(t('title.sourceUnavailable'));
    _homeCache[cacheKey] = {shelves: body.shelves || [], genres: body.genres || [], stamp,
                            expires: Date.now() + 900000};
    renderShelves();
    renderHomeExtras(_homeCache[cacheKey]);
  } catch (e) {
    if (e.name === 'AbortError') return;
    if (homeGeneration !== _catalogGeneration || _homeKey() !== cacheKey || _catalogSection || document.getElementById('search-input')?.value.trim()) return;
    host.innerHTML = `<div class="alert alert-warning" role="alert">${escapeHtml(t('title.sourceUnavailable'))} ` +
      `<button class="btn btn-primary btn-sm ms-2" data-action="search:retryHome">${escapeHtml(t('common.retry'))}</button></div>`;
  }
}

// The start page's own backdrop: a handful of titles the source is showing
// today, behind the headline. Decoration, so it is drawn from what has
// already been fetched and simply stays empty when there is nothing.
function _renderHeroArt(items) {
  const art = document.getElementById('search-hero-art');
  if (!art) return;
  const withArt = items.filter(i => i.poster);
  if (!withArt.length) { art.innerHTML = ''; return; }
  // Sampled without replacement, so the strip never repeats a title.
  const pool = [...withArt];
  const picked = [];
  while (picked.length < 7 && pool.length) {
    picked.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
  }
  art.innerHTML = picked
    .map(i => `<span style="background-image:url('${encodeURI(posterUrl(i))}')"></span>`)
    .join('');
}

// Today's top ten on the start page: keyed on the stable machine name, with the
// shown title as a fallback for a shelf whose key the source renamed.
function _isTop10Shelf(shelf) {
  return !!shelf && (shelf.key === 'top10' || shelf.title === 'Top 10 di oggi');
}

// StreamingCommunity's "recently added" shelf: vertical posters with a label.
function _isLatestShelf(shelf) {
  return !!shelf && (shelf.source || currentSource) === 'streamingcommunity'
    && (shelf.key === 'latest' || shelf.title === 'Aggiunti di recente');
}

function _shelfTitleMarkup(shelf) {
  return catalogLabelMarkup(shelf.title);
}

function renderShelves() {
  const host = document.getElementById('home-shelves');
  const entry = _homeCache[_homeKey()];
  const shelves = entry?.shelves || [];
  _unwireShelfArrows(host);
  host.innerHTML = shelves.length ? _cacheStampMarkup(entry?.stamp) : '';
  // One flat array across every rail, reset once here and appended to in order,
  // so openTitle(idx) needs no special case for the start page.
  _searchResults = [];
  _requestStatus = {};
  const ribbonIds = [];

  _shelfSyncs = [];
  shelves.forEach(shelf => {
    const section = document.createElement('div');
    section.className = 'shelf';
    section.innerHTML =
      `<div class="shelf-head"><div class="shelf-title">${_shelfTitleMarkup(shelf)}</div></div>` +
      '<div class="shelf-rail-wrap">' +
        `<button class="shelf-arrow shelf-arrow-prev" hidden data-i18n-aria-label="catalog.previous" aria-label="${t('catalog.previous')}">` +
          '<i class="ti ti-chevron-left"></i></button>' +
        '<div class="shelf-rail"></div>' +
        `<button class="shelf-arrow shelf-arrow-next" hidden data-i18n-aria-label="catalog.next" aria-label="${t('catalog.next')}">` +
          '<i class="ti ti-chevron-right"></i></button>' +
      '</div>';
    // /api/browse currently supports only these StreamingCommunity sections.
    // AnimeUnity's home rails do not use StreamingCommunity's browse endpoint.
    if (currentSource === 'streamingcommunity' && ['trending', 'latest', 'top10'].includes(shelf.key)) {
      section.querySelector('.shelf-head').insertAdjacentHTML('beforeend',
        `<button class="source-btn shelf-browse" data-action="catalog:open" data-section="${shelf.key}">${searchLabel('catalog.browse')} <i class="ti ti-arrow-right" aria-hidden="true"></i></button>`);
    }
    if (currentSource === 'animeunity' && typeof animeShelfSection === 'function' && animeShelfSection(shelf.key)) {
      section.querySelector('.shelf-head').insertAdjacentHTML('beforeend',
        `<button class="source-btn" data-action="anime:view" data-view="${animeShelfSection(shelf.key)}">${searchLabel('catalog.browse')}</button>`);
    }
    const ranked = _isTop10Shelf(shelf);
    if (ranked) section.className = 'shelf shelf-ranked';
    const latest = !ranked && _isLatestShelf(shelf);
    // "Aggiunti di recente": landscape cards, six to a screen (pages.css,
    // .shelf-latest), and each arrow click moves six, as on the source.
    if (latest) section.className = 'shelf shelf-latest';
    renderResultCards(shelf.items, section.querySelector('.shelf-rail'),
                      _searchResults.length, 'shelf-item', {
                        ranked, bare: true, portrait: ranked,
                        label: latest ? 'catalog.recentlyAdded' : '',
                        source: shelf.source || currentSource,
                      });
    _searchResults = _searchResults.concat(shelf.items);
    shelf.items.forEach(i => { if (i.type !== 'movie') ribbonIds.push(String(i.id)); });
    host.appendChild(section);
    _shelfSyncs.push(_wireShelfArrows(section));
  });
  _renderHeroArt(_searchResults);

  applyClientFilter();
  loadRequestStatuses(ribbonIds);
}

// The arrows scroll a few titles at a time rather than a whole screenful: the
// rail is a browse, and losing your place in it is worse than taking two clicks.
// The rail is circular: past the last title ">" returns to the first, and
// before the first "<" goes to the last. Both stay visible whenever the rail
// overflows; a rail that already fits shows neither.
let _shelfSyncs = [];

function _wireShelfArrows(section) {
  // A section can be wired again: the title page's "Correlati" rail is rebuilt
  // and wired on every render, over the same buttons. Without tearing down the
  // previous wiring each click ran once per wiring, so the rail stuttered.
  if (section._shelfArrowsAbort) section._shelfArrowsAbort.abort();
  const wiring = new AbortController();
  section._shelfArrowsAbort = wiring;
  const signal = wiring.signal;

  const rail = section.querySelector('.shelf-rail');
  const prev = section.querySelector('.shelf-arrow-prev');
  const next = section.querySelector('.shelf-arrow-next');

  // An arrow click moves six cards, but never more than fit whole on screen: a
  // longer step carries the cards between the two screenfuls past without ever
  // stopping on them, and an episode there could be neither seen nor
  // downloaded. A rail too short to scroll that far still steps as far: the
  // cards that come round the loop are shown by copies for the glide (glideAround).
  // The episode rail (title page) is laid out as screenfuls of whole cards
  // (pages.css, --ep-per-view) and asks for one screenful per click with
  // data-shelf-step="fit": there the step is every card that fits, uncapped.
  const SHELF_STEP = 6;
  const stepCap = section.dataset?.shelfStep === 'fit' ? Infinity : SHELF_STEP;
  // Card widths are fractions of the rail (1/6 of it, less the gaps), so the
  // measured distances carry rounding: a screenful of exactly six cards must
  // not count as 5.9999, and a step that equals the scroll range is not longer.
  const SLACK = 1;

  // The cards that take room: the start page's kind filter hides cards with
  // d-none and leaves them in the rail, and a hidden card's box is all zeros,
  // so measuring or rotating by it broke the step (a click did nothing).
  function shownCards() {
    return [...rail.children].filter(card => !card.classList?.contains('d-none'));
  }

  // Screen distance from the first card to the card `count` places on.
  function stepDistance(count) {
    const kids = shownCards();
    if (kids.length < 2) return 0;
    const far = kids[Math.min(count, kids.length - 1)];
    return far.getBoundingClientRect().left - kids[0].getBoundingClientRect().left;
  }

  // How many cards fit whole inside the rail's padding box, at least one.
  // Measured on every click: the window and the cards can change size.
  function fitCount() {
    const pitch = stepDistance(1);
    const card = shownCards()[0];
    if (pitch <= 0 || !card) return 1;
    const style = getComputedStyle(rail);
    const inner = rail.clientWidth - (parseFloat(style.paddingLeft) || 0) - (parseFloat(style.paddingRight) || 0);
    const gap = Math.max(0, pitch - card.offsetWidth);
    return Math.max(1, Math.floor((inner + gap + SLACK) / pitch));
  }

  // Moves `count` cards from one end of the rail to the other, so the rail is a
  // loop. An anchor card that stays on screen is held in place with a scroll
  // correction, so nothing visibly jumps. Forward: the first cards go to the end.
  // Backward: the last cards come to the front.
  function rotate(direction, count) {
    const kids = shownCards();
    if (kids.length <= count) return;
    const anchor = direction > 0 ? kids[count] : kids[0];
    const before = anchor.getBoundingClientRect().left;
    if (direction > 0) {
      kids.slice(0, count).forEach(node => rail.appendChild(node));
    } else {
      const group = kids.slice(kids.length - count);
      for (let i = group.length - 1; i >= 0; i--) rail.insertBefore(group[i], rail.firstChild);
    }
    const shift = anchor.getBoundingClientRect().left - before;
    rail.scrollLeft += shift;
    return shift;
  }

  // The glide moves the rail frame by frame with an ease-in-out curve, so the
  // motion is continuous. Native smooth scrolling is switched off for its
  // duration (.shelf-rail.is-gliding), so the browser does not fight it.
  const GLIDE_MS = 520;
  let glideState = null;

  // A glide over copies (glideAround) is finished at once when stopped: its
  // copies go and the real cards take their place, where the glide was heading.
  function stopGlide(keepGliding) {
    if (!glideState) return;
    const state = glideState;
    cancelAnimationFrame(state.frame);
    glideState = null;
    if (state.done) { rail.scrollLeft = state.to; state.done(); }
    if (!keepGliding) rail.classList.remove('is-gliding');
  }

  function glideTo(to, done) {
    // Snap stays off from the click to the end of the glide. Switched back on
    // between two glides, even just for the read below, it let the browser
    // snap the rail to a card mid-way and the cards jumped.
    stopGlide(true);
    rail.classList.add('is-gliding');
    const from = rail.scrollLeft;
    const change = to - from;
    if (Math.abs(change) < 1) {
      rail.scrollLeft = to;
      if (done) done();
      rail.classList.remove('is-gliding');
      return;
    }
    const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const state = {to, frame: 0, done};
    const startedAt = performance.now();
    const tick = now => {
      const t = Math.max(0, Math.min(1, (now - startedAt) / GLIDE_MS));
      rail.scrollLeft = from + change * ease(t);
      if (t < 1) {
        state.frame = requestAnimationFrame(tick);
      } else if (glideState === state) {
        glideState = null;
        if (done) done();
        rail.classList.remove('is-gliding');
      }
    };
    glideState = state;
    rail.classList.add('is-gliding');
    state.frame = requestAnimationFrame(tick);
  }

  // One click moves one step in its direction and never stops at an edge: at
  // the end the rail rotates so the first cards follow the last ones. A click
  // during a glide continues from where the rail is heading.
  function scrollByCards(direction) {
    // A glide over copies ends before anything is measured: the copies widen the rail.
    if (glideState?.done) stopGlide(true);
    const max = rail.scrollWidth - rail.clientWidth;
    if (max <= 4) return;
    // Every rail moves the same number of cards per click, however many titles
    // it holds or the kind filter leaves: the step used to shrink to what the
    // rail could scroll, so a short rail (Top 10, a filtered row, "Correlati")
    // moved one card a click while a long one moved five or six.
    const count = Math.min(stepCap, fitCount());
    const distance = stepDistance(count);
    if (distance <= 0) return;
    // Snap off before any scroll position is set, including the rotation below:
    // with snap on, the browser re-aligns the cards and the rail visibly shifts.
    rail.classList.add('is-gliding');
    let position = glideState ? glideState.to : rail.scrollLeft;
    // Rotate as soon as the step would be cut short by the end of the rail,
    // provided the correction fits both the rail now and where it is heading.
    // Where it does not (a rail shorter than two steps), the cards that come
    // round the loop are copied for the glide instead (glideAround).
    const live = rail.scrollLeft;
    const clipped = direction > 0 ? position + distance > max + 2 : position - distance < -2;
    const room = direction > 0
      ? Math.min(position, live) >= distance - 2
      : Math.max(position, live) + distance <= max + 2;
    if (clipped && !room) { glideAround(direction, count, distance, position); return; }
    if (clipped) {
      // The glide below restarts from the rail's live position, so a glide in
      // progress needs no correction of its own.
      position += rotate(direction > 0 ? 1 : -1, count) || 0;
    }
    glideTo(restOnCard(Math.max(0, Math.min(max, position + direction * distance)), position, direction, max));
  }

  // A full step on a rail that cannot scroll that far. The `count` cards that
  // come round the loop are copied onto the far end (forward) or the near end
  // (backward), so the rail glides the whole step over them; when the glide
  // ends the real cards take the copies' place and the copies go, with a scroll
  // correction that leaves the screen as it is. Each title is once in the
  // loop and a screen is narrower than the loop, so no title shows twice.
  function glideAround(direction, count, distance, position) {
    stopGlide(true);
    rail.classList.add('is-gliding');
    rail.scrollLeft = position;
    const kids = shownCards();
    if (kids.length <= count) { rail.classList.remove('is-gliding'); return; }
    const moving = direction > 0 ? kids.slice(0, count) : kids.slice(kids.length - count);
    const copies = moving.map(node => {
      const copy = node.cloneNode(true);
      copy.setAttribute?.('aria-hidden', 'true');
      copy.inert = true;
      return copy;
    });
    // A card that neither moves nor is copied holds the screen in place.
    const anchor = direction > 0 ? kids[count] : kids[0];
    const before = anchor.getBoundingClientRect().left;
    if (direction > 0) copies.forEach(copy => rail.appendChild(copy));
    else copies.forEach(copy => rail.insertBefore(copy, kids[0]));
    rail.scrollLeft += anchor.getBoundingClientRect().left - before;
    const from = rail.scrollLeft;
    const wide = rail.scrollWidth - rail.clientWidth;
    const target = restOnCard(Math.max(0, Math.min(wide, from + direction * distance)), from, direction, wide);
    glideTo(target, () => {
      const mark = anchor.getBoundingClientRect().left;
      if (direction > 0) moving.forEach(node => rail.appendChild(node));
      else moving.forEach(node => rail.insertBefore(node, copies[0]));
      copies.forEach(copy => rail.removeChild(copy));
      rail.scrollLeft += anchor.getBoundingClientRect().left - mark;
    });
  }

  // Scroll position at which `card` starts on the rail's padding edge: its snap
  // position too, since the snap inset equals the side padding (pages.css).
  function restingPlace(card) {
    const edge = rail.getBoundingClientRect().left + (rail.clientLeft || 0)
      + (parseFloat(getComputedStyle(rail).paddingLeft) || 0);
    return rail.scrollLeft + card.getBoundingClientRect().left - edge;
  }

  // The click comes to rest on the card nearest the target, ahead of `from` in
  // the click's direction. A target that adds distances drifts off the cards:
  // scrollLeft holds whole pixels while fractional cards (Correlati, episodes)
  // make a fractional step, and a wheel can leave the rail between two cards.
  // A rest on a card is also where the snap puts it, so nothing moves after.
  function restOnCard(target, from, direction, max) {
    let best = target;
    let off = Infinity;
    for (const card of shownCards()) {
      const stop = restingPlace(card);
      if (stop < -SLACK || stop > max + SLACK || (stop - from) * direction <= SLACK) continue;
      if (Math.abs(stop - target) < off) { off = Math.abs(stop - target); best = stop; }
    }
    return Math.max(0, Math.min(max, best));
  }

  // Which cards sit at the rail's visible edges: their hover zoom grows inward
  // (pages.css, .zoom-from-left / .zoom-from-right) so it stays inside the
  // rail. Measured here, once the rail has settled after a scroll, a resize or
  // an image load, never on hover: the hover must not wait for a layout read.
  // The holder (.shelf-item) is measured, not the card, which may be mid zoom;
  // the card sits at the holder's right end (a Top 10 numeral fills the left).
  function markEdges() {
    const box = rail.getBoundingClientRect?.();
    if (!box) return;
    for (const item of [...rail.children]) {
      const card = item.querySelector?.('.result-card');
      if (!card?.classList || !item.getBoundingClientRect) continue;
      const right = item.getBoundingClientRect().right;
      const left = right - card.offsetWidth;
      const growth = card.offsetWidth * .06; // half of the 1.12 hover zoom (pages.css)
      const fromLeft = left - growth < box.left;
      card.classList.toggle('zoom-from-left', fromLeft);
      card.classList.toggle('zoom-from-right', !fromLeft && right + growth > box.right);
    }
  }
  // A scroll fires every frame of a glide: the marks wait for it to settle.
  let edgeTimer = 0;
  function scheduleEdges() {
    if (typeof setTimeout !== 'function') return;
    clearTimeout(edgeTimer);
    edgeTimer = setTimeout(markEdges, 90);
  }

  function sync() {
    const max = rail.scrollWidth - rail.clientWidth;
    const scrollable = max > 4;   // a couple of pixels of rounding is not overflow
    // Never hidden at an end: the arrows wrap, so both are always usable here.
    prev.hidden = !scrollable;
    next.hidden = !scrollable;
    scheduleEdges();
  }

  prev.addEventListener('click', () => scrollByCards(-1), {signal});
  next.addEventListener('click', () => scrollByCards(1), {signal});
  rail.addEventListener('scroll', sync, {passive: true, signal});
  // A rail is measured before its posters have loaded and while the page is
  // still laying out, so the arrows of later rows were left hidden. Measure
  // again when the rail resizes and whenever an image inside it finishes.
  rail.addEventListener('load', sync, {capture: true, signal});
  let observer = null;
  if (typeof ResizeObserver === 'function') {
    observer = new ResizeObserver(sync);
    observer.observe(rail);
  }
  signal.addEventListener('abort', () => {
    stopGlide();
    if (edgeTimer) clearTimeout(edgeTimer);
    if (observer) observer.disconnect();
  });
  sync();
  return sync;
}

function _syncShelfArrows() {
  _shelfSyncs.forEach(sync => sync());
}

// Tears down the wiring of the rails under `root` before their markup is
// replaced: a rail dropped from the page kept its ResizeObserver and listeners,
// and with them the whole detached rail, for every re-render.
function _unwireShelfArrows(root) {
  if (!root?.querySelectorAll) return;
  root.querySelectorAll('.shelf, .shelf-rail-wrap').forEach(node => node._shelfArrowsAbort?.abort());
}

window.addEventListener('resize', _syncShelfArrows);

function itemMatchesFilter(item) {
  if (_kindFilter &&
      String(item.media_type || item.type || '').toLowerCase() !== _kindFilter) return false;
  if (_dubOnly && currentSource === 'animeunity' && !item.dubbed) return false;
  return true;
}

// The rails are whatever the source's front page holds: there is no server-side
// variant of them to ask for, and no paging to keep honest. So the chips hide
// cards instead of refetching — instant, and it cannot desynchronise an index,
// because nothing is removed and nothing is reordered.
function applyClientFilter() {
  const host = document.getElementById('home-shelves');
  if (!host) return;
  host.querySelectorAll('.shelf').forEach(section => {
    // "Top 10 di oggi" is the source's ranking, not a pool to narrow: filtered
    // by kind it could keep a single numbered card and read as broken.
    // The "Film" breadcrumb of a title page lands here with the filter on.
    const ranked = section.classList.contains('shelf-ranked');
    let visible = 0;
    section.querySelectorAll('.shelf-item').forEach(card => {
      const item = _searchResults[Number(card.dataset.idx)];
      const show = ranked || !item || itemMatchesFilter(item);
      card.classList.toggle('d-none', !show);
      if (show) visible++;
    });
    section.classList.toggle('d-none', visible === 0);
  });
  _syncShelfArrows();
}

// ── Request status on the result cards ─────────────────────────────────────────
//
// The one thing worth taking from Seerr: the state of a title is readable on the
// card itself, without opening anything.

const STATUS_RIBBONS = {
  pending:         { label: 'catalog.pending',    cls: 'ribbon-pending',   icon: 'ti-clock' },
  approved:        { label: 'catalog.approved',    cls: 'ribbon-approved',  icon: 'ti-check' },
  downloading:     { label: 'catalog.downloading',  cls: 'ribbon-download',  icon: 'ti-download' },
  // Not "Disponibile": the panel never learns how many episodes a series has
  // without asking the source, and this ribbon is painted from one call that
  // decorates a whole page of cards. "In libreria" is what it can actually
  // vouch for — the count says how much, instead of implying all of it.
  completed:       { label: 'catalog.inLibrary',  cls: 'ribbon-available', icon: 'ti-circle-check' },
  available:       { label: 'catalog.inLibrary',  cls: 'ribbon-available', icon: 'ti-circle-check' },
  denied:          { label: 'catalog.denied',    cls: 'ribbon-denied',    icon: 'ti-x' },
  failed:          { label: 'catalog.failed',      cls: 'ribbon-denied',    icon: 'ti-alert-triangle' },
  needs_attention: { label: 'catalog.attention',   cls: 'ribbon-attention', icon: 'ti-alert-circle' },
  cancelled:       { label: 'catalog.cancelled',    cls: 'ribbon-denied',    icon: 'ti-ban' },
};

async function loadRequestStatuses(externalIds) {
  if (!externalIds.length || !(can('REQUEST') || can('DOWNLOAD'))) return;
  if (!DOWNLOAD_SOURCES.includes(currentSource)) return;
  try {
    const statuses = await api.post('/api/requests/status',
      { source: currentSource, external_ids: externalIds });
    // Merged, not replaced. Called with only the new page's ids, an
    // assignment would wipe every ribbon already painted on the pages
    // before it, because renderRequestRibbons re-reads the whole map.
    // Staleness is bounded: _requestStatus is cleared on every fresh
    // search and on a source switch.
    Object.assign(_requestStatus, statuses);
    renderRequestRibbons();
  } catch (e) { /* the cards simply stay plain */ }
}

const IN_LIBRARY_STATUSES = new Set(['completed', 'available']);

// What the ribbon can add without overstating: one episode names itself, more
// than one is counted. The server sends season and episode_number precisely so
// this does not have to guess, and a film is never counted — it is one file,
// and films carry no ribbon anyway.
function ribbonDetail(info) {
  if (!IN_LIBRARY_STATUSES.has(info.status) || info.media_type === 'film') return '';
  const n = info.library_count || 0;
  if (n === 1 && info.season != null && info.episode_number != null) {
    const pad = v => String(v).padStart(2, '0');
    return `S${pad(info.season)}E${pad(info.episode_number)}`;
  }
  return n ? `${n} ep` : '';
}

function renderRequestRibbons() {
  document.querySelectorAll('[data-ribbon-for]').forEach(el => {
    const info = _requestStatus[el.dataset.ribbonFor];
    const style = info && STATUS_RIBBONS[info.status];
    if (!style) { el.innerHTML = ''; el.className = 'status-ribbon'; return; }
    const detail = ribbonDetail(info);
    el.className = `status-ribbon ${style.cls}`;
    el.innerHTML = `<i class="ti ${style.icon}"></i>${t(style.label)}` +
      (detail ? `<span class="ribbon-count">${escapeHtml(detail)}</span>` : '');
  });
}

// ── Delegated handlers ───────────────────────────────────────────────────────

registerActions({
  'catalog:open': d => openCatalog(d.section, d.genre),
  'catalog:home': () => { _catalogSection = null; navigate('search'); },
  'catalog:sections': () => loadHomeSections(),
  'search:source': d => setSource(d.source),
  'search:run':    () => doSearch(),
  'search:retryHome': () => showStartPage(),
  'rp:genre':      d => openRaiPlayGenre(d.genreId, d.genreName),
  'rp:allGenres':  () => closeRaiPlayGenre(),
  'search:more':   () => loadMoreResults(),
  'search:kind':   d => setKindFilter(d.kind),
  'search:dub':    d => setDubOnly(d.on === '1'),
  'search:open':   d => openTitle(Number(d.idx)),
  'search:watch':  d => openWatch(d.titleId),
  'search:watchPage': d => openRaiPlayPage(d.url),
  'search:download': d => downloadFromCard(Number(d.idx)),
});

// With the title page's defaults: Italian audio, Italian and English
// subtitles. startFilmDownload asks for a request instead when the user lacks
// the Download permission, as it does on the title page.
function downloadFromCard(idx) {
  downloadCardItem(_searchResults[idx]);
}

// Shared by every card list: the item is the one the card shows, whatever list
// it came from.
function downloadCardItem(item) {
  return item?.type === 'tv' ? downloadSeriesItem(item) : downloadFilmItem(item);
}

// Every season of a series, through the title page's own call. Its year and name
// come from the title page's metadata, because the folder is named after them
// and a search row has only the latest season's date (issue #21): without them
// nothing is queued. Episodes already in the library are skipped.
const _seriesStarting = new Set();   // a second click while the first is asking

async function downloadSeriesItem(item) {
  if (!item || item.type !== 'tv' || item.coming_soon || !(item.seasons_count > 0)) return;
  // Without the permission it is a request, season by season: the title page does it.
  if (!can('DOWNLOAD')) { _tpSeed = item; location.hash = titleHash(item); return; }
  const id = String(item.id);
  if (_seriesStarting.has(id)) return;
  _seriesStarting.add(id);
  try {
    if (!await scConfirm(t('ui.search.confirmSeries', {name: item.name, count: item.seasons_count}))) return;
    await ensureDomain();
    const meta = await api.get(`/api/metadata/tv/${encodeURIComponent(id)}`, {
      slug: item.slug || '', version: currentVersion || '', source: 'streamingcommunity',
      lang: scLanguage.current() === 'en' ? 'en' : 'it',
    });
    if (!meta || meta.source === 'none') { showToast(t('title.sourceUnavailable'), 'danger'); return; }
    await _startBatch('/api/download/series', {
      source: 'streamingcommunity', tv_id: item.id, slug: item.slug || '',
      tv_name: meta.name || item.name, year: meta.year || null,
      audio_languages: ['ita'], subtitle_languages: ['ita', 'eng'],
      scheduled_at: null, only_missing: true,
    });
  } catch (e) {
    showToast(errText(e, t('title.startError')), 'danger');
  } finally {
    _seriesStarting.delete(id);
  }
}

function downloadFilmItem(item) {
  if (!item || item.type !== 'movie' || item.coming_soon) return;
  if ((item.source || currentSource) === 'raiplay') {
    const url = raiPlayPageUrl(item);
    if (url) startFilmDownload(item.id, item.name, itemYear(item), null, null, null, item.poster || null, 'raiplay', url);
    return;
  }
  // year is a string on the server (FilmDownloadRequest), as on the title page.
  startFilmDownload(item.id, item.name, itemYear(item), null, null, null, item.poster || null);
}

// Opens the source's watch page in a new tab. The tab is opened at once, while
// the click is still a user gesture, and pointed at the address when it arrives.
async function openWatch(titleId, episodeId = null) {
  const tab = window.open('about:blank', '_blank');
  try {
    const query = episodeId != null ? {episode: String(episodeId)} : {};
    const data = await api.get(`/api/titles/streamingcommunity/${encodeURIComponent(String(titleId))}/watch-url`, query);
    if (tab) { tab.opener = null; tab.location = data.url; }
    else window.open(data.url, '_blank', 'noopener');
  } catch (err) {
    if (tab) tab.close();
    showToast(errText(err, t('ui.search.watchError')), 'danger');
  }
}

// A RaiPlay card's public page, only when it is on www.raiplay.it over HTTPS.
// page_url comes from the search and home payloads; video_page_url (a film's
// own page) is the fallback.
const RAIPLAY_PAGE_PREFIX = 'https://www.raiplay.it/';
function raiPlayPageUrl(item) {
  for (const url of [item?.page_url, item?.video_page_url]) {
    if (typeof url === 'string' && url.startsWith(RAIPLAY_PAGE_PREFIX)) return url;
  }
  return null;
}

// Opens that page in a new tab. The address is checked again here: it comes
// back from the card's data-url attribute.
function openRaiPlayPage(url) {
  if (typeof url !== 'string' || !url.startsWith(RAIPLAY_PAGE_PREFIX)) return;
  window.open(url, '_blank', 'noopener,noreferrer');
}


// ── The address ──────────────────────────────────────────────────────────────
//
// The query is the page here, so it is what the link has to carry. The page
// number is not: restoring "page 4" would mean four requests to the source
// before anything appeared, and the results of pages 1-3 are what the user
// actually wants back first.

let _catalogSection = null;
let _catalogAbort = null;
let _catalogGeneration = 0;
let _homeSectionState = null;
let _homeObserver = null;

function _cancelCatalogWork() {
  if (typeof cancelAnimeBrowse === 'function') cancelAnimeBrowse();
  _catalogGeneration++;
  _catalogAbort?.abort();
  _homeAbort?.abort();
  _homeObserver?.disconnect();
  _homeSectionState = null;
  _loadingMore = false;
  const heading = document.getElementById('catalog-heading');
  if (heading) heading.hidden = true;
}

function openCatalog(section, genre) {
  navigate('search', [], {section, genre: genre || null});
}

// RaiPlay: genre chips above the front page, or a "back" bar above a genre's shelves.
function renderRaiPlayGenres(entry) {
  const host = document.getElementById('home-shelves');
  const extra = document.createElement('div');
  extra.id = 'home-extra';
  if (_rpGenre) {
    extra.innerHTML = '<div class="search-filters">' +
      `<button class="source-btn" data-action="rp:allGenres"><i class="ti ti-arrow-left" aria-hidden="true"></i> ${escapeHtml(t('raiplay.allGenres'))}</button>` +
      `<span class="fm-meta ms-2">${escapeHtml(_rpGenre.name)}</span></div>`;
  } else {
    extra.innerHTML = '<div class="search-filters" id="home-genres"></div>';
    const genres = extra.querySelector('#home-genres');
    (entry.genres || []).forEach(g => {
      const button = document.createElement('button');
      button.className = 'source-btn';
      button.dataset.action = 'rp:genre';
      button.dataset.genreId = g.id;
      button.dataset.genreName = g.name;
      button.textContent = catalogLabel(g.name);
      genres.appendChild(button);
    });
  }
  host.prepend(extra);
}

// The genre an id and a name stand for, or null when the id is not one.
function _raiPlayGenre(id, name) {
  return /^[a-z0-9-]{1,80}$/.test(id || '') ? {id, name: String(name || id).slice(0, 80)} : null;
}

function openRaiPlayGenre(id, name) {
  const genre = _raiPlayGenre(id, name);
  if (currentSource !== 'raiplay' || !genre) return;
  _rpGenre = genre;
  syncHash();
  showStartPage();
}

function closeRaiPlayGenre() {
  _rpGenre = null;
  syncHash();
  showStartPage();
}

function renderHomeExtras(entry) {
  if (currentSource === 'raiplay') return renderRaiPlayGenres(entry);
  if (currentSource !== 'streamingcommunity') return;
  const host = document.getElementById('home-shelves');
  const extra = document.createElement('div');
  extra.id = 'home-extra';
  extra.innerHTML = '<div class="search-filters" id="home-genres"></div>' +
    '<div id="home-extra-rows"></div><div class="text-center my-3">' +
    `<button class="source-btn" data-action="catalog:sections" id="home-sections-more">${searchLabel('catalog.moreGenres')}</button></div>`;
  host.appendChild(extra);
  const genres = extra.querySelector('#home-genres');
  entry.genres.forEach(g => {
    const button = document.createElement('button');
    button.className = 'source-btn';
    button.dataset.catalogLabel = g.name;
    button.textContent = catalogLabel(g.name);
    button.dataset.action = 'catalog:open';
    button.dataset.section = 'genre';
    button.dataset.genre = String(g.id);
    genres.appendChild(button);
  });
  _homeSectionState = {generation: _catalogGeneration, loading: false, offset: 0,
    sections: [{section: 'upcoming', title: 'In arrivo'},
      ...entry.genres.map(g => ({section: 'genre', genre_id: g.id, title: g.name}))]};
  if (typeof IntersectionObserver !== 'undefined') {
    _homeObserver = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) loadHomeSections();
    }, {rootMargin: '200px'});
    _homeObserver.observe(extra.querySelector('#home-sections-more'));
  }
  loadHomeSections();
}

async function loadHomeSections() {
  const state = _homeSectionState;
  if (!state || state.loading || state.generation !== _catalogGeneration) return;
  const batch = state.sections.slice(state.offset, state.offset + 3);
  if (!batch.length) return;
  state.loading = true;
  const button = document.getElementById('home-sections-more');
  button.disabled = true;
  const rows = await Promise.all(batch.map(async spec => {
    try { return {spec, data: await api.get('/api/home/section', {
      section: spec.section, genre_id: spec.genre_id,
    })}; } catch (error) { return {spec, error}; }
  }));
  if (state !== _homeSectionState || state.generation !== _catalogGeneration) return;
  let failures = 0;
  rows.forEach(({spec, data, error}) => {
    if (error) { failures++; return; }
    const section = document.createElement('section');
    section.className = 'shelf';
    section.innerHTML = `<div class="shelf-head"><div class="shelf-title">${catalogLabelMarkup(data.title)}</div>` +
      `<button class="source-btn shelf-browse" data-action="catalog:open" data-section="${spec.section}"` +
      ` data-genre="${spec.genre_id || ''}">${searchLabel('catalog.browse')} <i class="ti ti-arrow-right" aria-hidden="true"></i></button></div>` +
      `<div class="shelf-rail-wrap"><button class="shelf-arrow shelf-arrow-prev" hidden data-i18n-aria-label="catalog.previous" aria-label="${t('catalog.previous')}">` +
      `<i class="ti ti-chevron-left"></i></button>` +
      `<div class="shelf-rail"></div><button class="shelf-arrow shelf-arrow-next" hidden data-i18n-aria-label="catalog.next" aria-label="${t('catalog.next')}">` +
      `<i class="ti ti-chevron-right"></i></button></div>`;
    renderResultCards(data.items.slice(0, 30), section.querySelector('.shelf-rail'), _searchResults.length,
                      'shelf-item', {bare: true});
    _searchResults.push(...data.items.slice(0, 30));
    if (!data.items.length) section.insertAdjacentHTML('beforeend', `<p class="text-muted">${searchLabel('catalog.empty')}</p>`);
    document.getElementById('home-extra-rows').appendChild(section);
    _shelfSyncs.push(_wireShelfArrows(section));
    loadRequestStatuses(data.items.filter(i => i.type !== 'movie').map(i => String(i.id)));
  });
  state.offset += batch.length;
  // Failed sections remain retryable without repeating the successful rows.
  state.sections.push(...rows.filter(row => row.error).map(row => row.spec));
  state.loading = false;
  button.disabled = false;
  button.dataset.i18n = failures ? 'catalog.retrySections' : 'catalog.moreGenres';
  button.textContent = t(button.dataset.i18n);
  button.hidden = state.offset >= state.sections.length;
  if (failures) _homeObserver?.disconnect();
  applyClientFilter();
}

async function loadCatalog(append = false) {
  if (append && (_loadingMore || _searchExhausted)) return;
  if (!append) {
    _cancelCatalogWork();
    _homeAbort?.abort();
    _searchAbort?.abort();
    _catalogAbort = new AbortController();
    _searchPage = 1;
    _searchResults = [];
    _searchExhausted = false;
    _setStartPageVisible(false);
    _showSearchSkeletons();
    _setMoreVisible(false);
  }
  const generation = _catalogGeneration;
  const spec = {..._catalogSection};
  _loadingMore = true;
  const more = document.getElementById('search-more-btn');
  more.disabled = true;
  const heading = document.getElementById('catalog-heading');
  heading.hidden = false;
  document.getElementById('catalog-title').dataset.catalogLabel = 'Catalogo';
  document.getElementById('catalog-title').textContent = t('catalog.title');
  try {
    await ensureDomain();
    if (generation !== _catalogGeneration) return;
    const data = await api.get('/api/browse', {...spec, page: append ? _searchPage + 1 : 1,
      media_type: _kindFilter || undefined}, {signal: _catalogAbort.signal});
    if (generation !== _catalogGeneration) return;
    const container = document.getElementById('search-results');
    if (!append) container.innerHTML = '';
    renderResultCards(data.items, container, _searchResults.length);
    _searchResults.push(...data.items);
    _searchPage = data.page;
    _searchExhausted = !data.has_more;
    document.getElementById('catalog-title').dataset.catalogLabel = data.title;
    document.getElementById('catalog-title').textContent = catalogLabel(data.title);
    if (!_searchResults.length) container.innerHTML = `<p class="text-muted">${searchLabel('catalog.empty')}</p>`;
    _setMoreVisible(data.has_more);
    loadRequestStatuses(data.items.filter(i => i.type !== 'movie').map(i => String(i.id)));
  } catch (error) {
    if (error.name === 'AbortError' || generation !== _catalogGeneration) return;
    const detail = errText(error, t('catalog.unavailable'));
    if (!append) document.getElementById('search-results').textContent = _quietSourceLimit(detail) ? '' : detail;
    else if (!_quietSourceLimit(detail)) showToast(detail, 'danger');
  } finally {
    if (generation === _catalogGeneration) { _loadingMore = false; more.disabled = false; }
  }
}

registerPageHash('search', {
  read: () => ({
    params: {
      q: document.getElementById('search-input')?.value.trim() || null,
      src: currentSource,
      type: _kindFilter || null,
      dub: _dubOnly ? '1' : null,
      section: _catalogSection?.section || null,
      genre: _catalogSection?.genre_id || null,
      // RaiPlay's genre page; its name comes along because only the front
      // page's answer lists the names.
      rg: (currentSource === 'raiplay' && _rpGenre?.id) || null,
      rgn: (currentSource === 'raiplay' && _rpGenre?.name) || null,
      ...(typeof animeHashState === 'function' ? animeHashState() : {}),
    },
  }),
  // The start page is as tall as its rows, a search as its cards.
  anchor: () => {
    const shelves = document.getElementById('home-shelves');
    return shelves && shelves.style.display !== 'none' ? shelves : document.getElementById('search-results');
  },
  // Nothing else writes in this page while another is up, except a domain
  // change, which empties the results: then it is loaded again.
  resume: hash => {
    if (!_searchResults.length || hashFor('search', [], PAGE_HASH.search.read().params) !== hash) return false;
    sessionStorage.removeItem('sc.search.return');
    _searchResuming = true;
    return true;
  },
  apply: params => {
    _cancelCatalogWork();
    _catalogSection = ['trending', 'latest', 'top10', 'upcoming', 'genre'].includes(params.section)
      ? {section: params.section, genre_id: params.section === 'genre' ? Number(params.genre) : undefined} : null;
    const input = document.getElementById('search-input');
    if (input) input.value = params.q || '';
    // Not setSource(): that clears the grid and re-runs the search, which is
    // the opposite of restoring one. Only the parts that are state.
    // The catalogue browse is StreamingCommunity only; otherwise the address
    // names the source; an address without one, or with the retired src=all,
    // opens StreamingCommunity.
    currentSource = _catalogSection ? 'streamingcommunity' : _panelSource(params.src);
    document.getElementById('src-sc')?.classList.toggle('active', currentSource === 'streamingcommunity');
    document.getElementById('src-au')?.classList.toggle('active', currentSource === 'animeunity');
    document.getElementById('src-rai')?.classList.toggle('active', currentSource === 'raiplay');
    if (input) input.dataset.i18nPlaceholder = currentSource === 'animeunity' ? 'search.animePlaceholder' : 'search.placeholder';
    if (input) input.placeholder = currentSource === 'animeunity' ? t('search.animePlaceholder') : t('search.placeholder');
    _rpGenre = currentSource === 'raiplay' ? _raiPlayGenre(params.rg, params.rgn) : null;
    _kindFilter = params.type || '';
    _dubOnly = params.dub === '1';
    if (typeof restoreAnimeBrowse === 'function') restoreAnimeBrowse(params);
    _searchResults = [];
    _searchPage = 1;
    _searchExhausted = false;
    renderSearchFilters();
    const saved = sessionStorage.getItem('sc.search.return');
    if (saved) {
      sessionStorage.removeItem('sc.search.return');
      try {
        const state = JSON.parse(saved);
        if (state.hash === location.hash && Array.isArray(state.results)) {
          _searchResults = state.results;
          _searchPage = Number(state.page) || 1;
          _searchExhausted = !!state.exhausted;
          const container = document.getElementById('search-results');
          container.innerHTML = '';
          renderResultCards(_searchResults, container, 0);
          _setMoreVisible(!_searchExhausted);
          loadRequestStatuses(_searchResults.filter(i => i.type !== 'movie').map(i => String(i.id)));
        }
      } catch (_) {}
    }
  },
});

// Update labels in place: card indices, paging, scroll positions and requests stay intact.
// The orange date banner of a title not out yet: a film or series flagged
// coming_soon, or a series with a season not out yet. Date when known.
// The single test behind the orange "In arrivo" banner, which
// _cardWatchAttrs reuses so a card with the banner never has Riproduci: a
// title flagged coming_soon, or a series with a season not out yet
// (upcoming_seasons, whatever seasons_count says).
function isUpcomingItem(item) {
  if (!item) return false;
  return !!item.coming_soon || (item.type === 'tv' && !!item.upcoming_seasons?.length);
}

function upcomingBannerHtml(item, cls = 'badge') {
  if (!isUpcomingItem(item)) return '';
  const date = releaseDateLabel(item.release_date);
  const label = date ? escapeHtml(t('title.upcomingOn', {date}))
    : searchLabel(item.coming_soon ? 'catalog.upcoming' : 'catalog.upcomingSeason');
  return `<span class="${cls} upcoming-date">${label}</span>`;
}

function searchLabel(key, fallback = '') {
  return key ? `<span data-i18n="${key}">${escapeHtml(t(key))}</span>` : escapeHtml(fallback);
}
const CATALOG_LABEL_KEYS = {
  "Catalogo": "catalog.title",
"Azione": "catalog.genre0",
"Avventura": "catalog.genre1",
"Animazione": "catalog.genre2",
"Commedia": "catalog.genre3",
"Crime": "catalog.genre4",
"Documentario": "catalog.genre5",
"Dramma": "catalog.genre6",
"Drammatico": "catalog.genre7",
"Famiglia": "catalog.genre8",
"Fantasy": "catalog.genre9",
"Fantascienza": "catalog.genre10",
"Horror": "catalog.genre11",
"Mistero": "catalog.genre12",
"Musica": "catalog.genre13",
"Romance": "catalog.genre14",
"Romantico": "catalog.genre15",
"Storia": "catalog.genre16",
"Thriller": "catalog.genre17",
"Guerra": "catalog.genre18",
"Western": "catalog.genre19",
"Sci-Fi & Fantasy": "catalog.genre20",
"Action & Adventure": "catalog.genre21",
"Bambini": "catalog.genre22",
"Film TV": "catalog.genre23",

  "In arrivo": "catalog.upcoming",
  "Di tendenza": "catalog.trending",
  "Aggiunti di recente": "catalog.latest",
  "Top 10 di oggi": "catalog.top10",
  "Ultimi episodi": "catalog.latestEpisodes",
  "In evidenza": "catalog.featured",
  "Ultimi anime aggiunti": "catalog.latestAnimes",
  "Anime in arrivo": "catalog.upcomingAnimes",
  "Anime più visti oggi": "catalog.topAnimeDay",
  "Anime più visti della settimana": "catalog.topAnimeWeek",
  "Anime più visti del mese": "catalog.topAnimeMonth",
  // RaiPlay names, sent by the source in Italian.
  "Hero": "catalog.rai.0",
  "Da Non Perdere": "catalog.rai.1",
  "Top 10 RaiPlay": "catalog.rai.2",
  "Un Natale da Favola": "catalog.rai.3",
  "I regali di RaiPlay Bambini": "catalog.rai.4",
  "I Cult dei Bambini": "catalog.rai.5",
  "La magia del Natale": "catalog.rai.6",
  "Commedie sotto l'albero": "catalog.rai.7",
  "Natale in casa De Filippo": "catalog.rai.8",
  "Natale all'italiana": "catalog.rai.9",
  "Stelle di Natale": "catalog.rai.10",
  "Serie Original RaiPlay": "catalog.rai.11",
  "Programmi Original": "catalog.rai.12",
  "Offerta Bambini in Esclusiva": "catalog.rai.13",
  "Film in Esclusiva": "catalog.rai.14",
  "Crime - Delitti e Misteri": "catalog.rai.15",
  "L'informazione Rai": "catalog.rai.16",
  "L'Italia delle Regioni": "catalog.rai.17",
  "Film": "catalog.rai.18",
  "Film anche in lingua originale": "catalog.rai.19",
  "Serie italiane": "catalog.rai.20",
  "Serie internazionali": "catalog.rai.21",
  "Docu-Serie": "catalog.rai.22",
  "Documentari": "catalog.rai.23",
  "Intrattenimento": "catalog.rai.24",
  "Approfondimento": "catalog.rai.25",
  "Cronaca e attualità": "catalog.rai.26",
  "Sport": "catalog.rai.27",
  "Teche Rai": "catalog.rai.28",
  "Teen": "catalog.rai.29",
  "Musica italiana": "catalog.rai.30",
  "Musica internazionale": "catalog.rai.31",
  "Scuola e Learning": "catalog.rai.32",
  "Divulgazione": "catalog.rai.33",
  "Sostenibilità": "catalog.rai.34",
  "Istituzioni": "catalog.rai.35",
  "Programmi": "catalog.rai.36",
  "Original": "catalog.rai.37",
  "Musica e teatro": "catalog.rai.38"
};
function catalogLabel(value) {
  return CATALOG_LABEL_KEYS[value] ? t(CATALOG_LABEL_KEYS[value]) : value;
}
function catalogLabelMarkup(value) {
  return `<span data-catalog-label="${escapeHtml(value)}">${escapeHtml(catalogLabel(value))}</span>`;
}
window.addEventListener('sc:language-changed', () => {
  const root = document.getElementById('page-search');
  if (!root) return;
  scLanguage.localize(root);
  const input = document.getElementById('search-input');
  const key = currentSource === 'animeunity' ? 'search.animePlaceholder' : 'search.placeholder';
  if (input) { input.dataset.i18nPlaceholder = key; input.placeholder = t(key); }
  renderSearchFilters();
  renderRequestRibbons();
  root.querySelectorAll('[data-catalog-label]').forEach(node => {
    node.textContent = catalogLabel(node.dataset.catalogLabel);
  });
});

// Only StreamingCommunity titles have numeric ids on /api/metadata. RaiPlay
// (metadata-only) ids are "programmi:<slug>": asking the metadata route for
// them is a 400 on every card, so those cards simply keep their own artwork.
