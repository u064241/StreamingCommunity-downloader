// Hash routing.
//
// Every page has an address, and an address carries enough to rebuild what you
// were looking at: which page, and that page's own state — the query you
// typed, the filter you picked, the season you were on. Reload, paste a link,
// or press Back, and you land where you were rather than on the default page.
//
// Grammar: #/<page>[/<extra>...][?<k=v&...>]
//
//   #/downloads?f=error
//   #/search?q=dune&src=animeunity&type=tv
//   #/title/tv/1234/nome-serie?s=3
//   #/settings/nomi
//
// Two rules make this loop-free, and both matter:
//
//   - Writing the address uses history.replaceState, which does NOT fire
//     hashchange. That is what lets showPage() and every filter write the
//     address without routing straight back into themselves.
//   - Navigating assigns location.hash, which DOES fire hashchange, and the
//     routing happens there. So there is exactly one path into a page change.

// The word in the address is not always the internal page id: "detail" is the
// name of a div, "title" is what belongs in a URL.
const HASH_TO_PAGE = { title: 'detail' };
const PAGE_TO_HASH = { detail: 'title' };

// Each page says how to read its own state out and put it back. Registered by
// the page, not listed here, for the same reason actions are: the router has
// no business knowing what a filter is called.
//
//   read()  -> { extra: [...], params: {...} }  (both optional)
//   apply(params, extra)  -> set state, WITHOUT rendering; the loader that
//                            showPage() fires does the rendering.
//   resume(hash)  -> true when the page still holds that address, rendered.
//   anchor()      -> the element the list starts at (scroll position).
//                    Both optional.
const PAGE_HASH = Object.create(null);

function registerPageHash(page, spec) { PAGE_HASH[page] = spec; }

// Every list page has the same strip of pills, and each one had its own copy
// of this line.
function setActivePill(containerId, filter) {
  document.querySelectorAll(`#${containerId} .queue-filter`).forEach(el =>
    el.classList.toggle('active', el.dataset.filter === filter));
}

function parseHash() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  if (!raw) return null;
  const [path, query] = raw.split('?');
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent);
  if (!parts.length) return null;
  const params = {};
  new URLSearchParams(query || '').forEach((value, key) => { params[key] = value; });
  return { page: HASH_TO_PAGE[parts[0]] || parts[0], extra: parts.slice(1), params };
}

function hashFor(page, extra = [], params = {}) {
  const path = [PAGE_TO_HASH[page] || page, ...extra]
    .filter(part => part !== null && part !== undefined && part !== '')
    .map(part => encodeURIComponent(String(part)))
    .join('/');
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    // A default is absent from the address rather than spelled out: the
    // common case should produce the short link.
    if (value !== null && value !== undefined && value !== '') query.set(key, String(value));
  }
  const suffix = query.toString();
  return `#/${path}${suffix ? `?${suffix}` : ''}`;
}

// Which page is on screen. Set by showPage, so syncHash() does not have to
// re-derive it from the DOM every time a filter moves.
let _routePage = null;

/** Write the current page and its state into the address. Fires nothing. */
function syncHash(page = _routePage) {
  if (!page) return;
  const state = PAGE_HASH[page]?.read?.() || {};
  const next = hashFor(page, state.extra || [], state.params || {});
  if (next !== location.hash) history.replaceState(null, '', next);
}

/** Go to a page. Assigns the hash, so the routing happens in one place. */
function navigate(page, extra = [], params = {}) {
  const next = hashFor(page, extra, params);
  if (next === location.hash) routeFromHash();   // same address, still re-enter
  else location.hash = next;
}

// A page is reachable when its nav link is. initAuth() has already hidden the
// ones this user has no permission for, so the sidebar is the single source of
// truth — rather than a second copy of the permission rule living here, which
// is exactly how three files came to disagree once before.
function pageIsReachable(page) {
  const link = document.querySelector(`.nav-link[data-page="${page}"]`);
  // detail and settings have no nav entry and carry their own gates.
  if (!link) return true;
  const item = link.closest('li');
  return !item || item.style.display !== 'none';
}

function routeFromHash() {
  const route = parseHash();

  // No address yet — a cold load, or Back past the first page.
  if (!route) { showPage(defaultPage()); return; }

  if (route.page === 'detail') {
    const [type, id, slug] = route.extra;
    if (!type || !id) { showPage(defaultPage()); return; }
    const season = parseInt(route.params.s, 10);
    const source = route.params.src || (type === 'anime' ? 'animeunity' : 'streamingcommunity');
    // Re-entering the same title must not refetch it.
    if (_tp && _tp.type === type && String(_tp.id) === id && _tp.source === source
        && (type !== 'anime' || (_tp.animeLanguage || null) === (route.params.lang || null))) {
      showPage('detail');
      const selectedSeason = season > 0 ? season : (_tp.seasonNumbers?.[0] || 1);
      if (selectedSeason !== _tp.season) tpLoadSeason(selectedSeason);
      return;
    }
    loadTitlePage({ page: 'detail', type, id, slug: slug || '',
                    source, language: type === 'anime' ? route.params.lang || null : null,
                    season: season > 0 ? season : 1 });
    return;
  }

  if (route.page === 'settings') { openSettingsPage(route.extra[0] || null); return; }

  // A link to a page this user cannot open lands them somewhere real, with the
  // address corrected, rather than on a blank pane fed by 403s.
  if (!pageIsReachable(route.page)) { showPage(defaultPage()); return; }

  // Back to a list that is still in the page as it was left: shown again as it
  // is, with its rails and its loaded pages, instead of being fetched anew.
  if (_routePage !== route.page && PAGE_HASH[route.page]?.resume?.(location.hash)) {
    showPage(route.page);
    return;
  }

  showPage(route.page, route.params);
}

// ── Where you were in a list ─────────────────────────────────────────────────
//
// The scroll position of the list pages, by address, kept for this tab. It is
// written when a list is left and read when the same address comes back,
// whether through Back, the title page's own back button or a reload.

const LIST_PAGES = ['search', 'archive'];
const SCROLL_KEY = 'sc.scroll';
const RETURN_KEY = 'sc.list.return';
const SCROLL_KEPT = 50;            // addresses remembered
const SCROLL_WAIT_MS = 8000;       // how long a list may take to grow back

function _scrollMemory() {
  try { return JSON.parse(sessionStorage.getItem(SCROLL_KEY) || '{}') || {}; } catch (_) { return {}; }
}

// Where the list itself starts in the document. What sits above it can change
// height in the meantime ("Visti di recente" gains its first title), so the
// position is remembered against the list, not against the page.
function _listTop(page) {
  const box = PAGE_HASH[page]?.anchor?.()?.getBoundingClientRect?.();
  return box ? box.top + (window.scrollY || 0) : 0;
}

function rememberScroll(hash, page) {
  if (!hash) return;
  const memory = _scrollMemory();
  delete memory[hash];             // re-inserted last: the oldest go first
  memory[hash] = {y: window.scrollY || 0, top: _listTop(page)};
  Object.keys(memory).slice(0, -SCROLL_KEPT).forEach(key => { delete memory[key]; });
  try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify(memory)); } catch (_) { /* no storage: no memory */ }
}

// The list the current title was opened from, or null.
function listReturnHash() {
  try {
    const hash = sessionStorage.getItem(RETURN_KEY) || '';
    return LIST_PAGES.some(page => hash.startsWith(`#/${page}`)) ? hash : null;
  } catch (_) { return null; }
}

let _scrollRun = 0;
function cancelScrollRestore() { _scrollRun++; }

// Repeated until the list is tall enough: it may be coming back from the
// server, and the start page loads its lower rows only as they get near.
// The user's first gesture ends it, so it never fights them.
function restoreScroll(hash, page) {
  const run = ++_scrollRun;
  const saved = _scrollMemory()[hash];
  if (!saved || !(saved.y > 0)) { window.scrollTo?.({top: 0, behavior: 'instant'}); return; }
  const deadline = Date.now() + SCROLL_WAIT_MS;
  let ticks = 0;
  const step = () => {
    if (run !== _scrollRun || _routePage !== page) return;
    const moved = saved.y > saved.top ? _listTop(page) - saved.top : 0;
    const target = Math.max(0, saved.y + moved);
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo({top: Math.min(target, max), behavior: 'instant'});
    const placeholder = document.querySelector(`#page-${page} .skeleton`);
    const loading = !!placeholder && placeholder.offsetParent !== null;
    // A few rounds at least: the old content can still be up in the first one.
    if ((++ticks >= 3 && !loading && max >= target - 1) || Date.now() > deadline) return;
    setTimeout(step, 100);
  };
  step();
}

/** After a routing: put the page where it belongs vertically. */
function settleScroll(hash = location.hash) {
  const page = parseHash()?.page;
  const isList = LIST_PAGES.includes(page);
  // Per history entry. The browser's own restoration runs against the page
  // being left, so the lists and the titles do without it.
  if (typeof history !== 'undefined') history.scrollRestoration = isList || page === 'detail' ? 'manual' : 'auto';
  if (isList) { restoreScroll(hash, page); return; }
  cancelScrollRestore();
  if (page === 'detail') window.scrollTo?.({top: 0, behavior: 'instant'});
}

function onHashChange(event) {
  const from = _routePage;         // still the page being left
  const left = String(event?.oldURL || '').split('#')[1];
  // Before routing: showPage() rewrites the address in its canonical form.
  const hash = location.hash;
  if (left && LIST_PAGES.includes(from)) {
    rememberScroll(`#${left}`, from);
    if (parseHash()?.page === 'detail') {
      try { sessionStorage.setItem(RETURN_KEY, `#${left}`); } catch (_) { /* as above */ }
    }
  }
  routeFromHash();
  settleScroll(hash);
}

window.addEventListener('hashchange', onHashChange);
window.addEventListener('pagehide', () => {
  if (LIST_PAGES.includes(_routePage)) rememberScroll(location.hash, _routePage);
});
['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach(name =>
  window.addEventListener(name, cancelScrollRestore, {passive: true, capture: true}));

// No DOMContentLoaded listener here on purpose. This file loads before app.js,
// so its listener would run before initAuth() — with no permissions resolved
// yet — and then app.js's boot would finish by calling showPage(defaultPage())
// and overwrite whatever the address had asked for. A pasted title link lost
// that race and landed on the search page. app.js's boot calls routeFromHash()
// as its last step instead, which is both ordered and the only caller.
