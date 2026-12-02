// Hover zoom and the "Aggiunti di recente" row (2026-12-02):
// (a) the zoom starts at once: nothing on the pointerover path reads the layout
//     or writes an inline style before the CSS zoom; the zoom origin comes from
//     the stylesheet, and a rail card at a visible edge carries a class set
//     beforehand (after a scroll, resize or image load), not on hover;
// (b) the catalogue grid ("Sfoglia tutti") zooms exactly like the rails, with
//     the origin kept at the centre (a grid has no row edges);
// (c) the StreamingCommunity "Aggiunti di recente" row has narrower posters
//     than the other rows and each arrow click moves every card that fits.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const css = fs.readFileSync('app/static/css/pages.css', 'utf8').replace(/\r\n/g, '\n');
const js = fs.readFileSync('app/static/page-search.js', 'utf8').replace(/\r\n/g, '\n');

function rule(selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`));
  return m ? m[1] : '';
}

function fnBody(name) {
  const start = js.indexOf(`function ${name}(`);
  assert.ok(start >= 0, `${name} not found`);
  return js.slice(start, js.indexOf('\n}\n', start));
}

// ── (a) ─────────────────────────────────────────────────────────────────────
test('(a) the pointerover path reads no layout and writes no inline style', () => {
  const body = fnBody('_onCardPointerOver');
  for (const read of ['getBoundingClientRect', 'offsetWidth', 'offsetLeft', 'clientWidth',
    'getComputedStyle', 'style.']) {
    assert.ok(!body.includes(read), `_onCardPointerOver uses ${read}`);
  }
});

test('(a) the zoom origin and the positioning live on the card itself, not on :hover', () => {
  const base = rule('.result-card');
  const hover = rule('.result-card:hover');
  assert.match(base, /transform-origin:\s*center 18%/);
  assert.match(base, /position:\s*relative/);
  // A hover that changes position or the origin re-lays out the card and,
  // on leaving, makes the shrinking card jump to another origin.
  assert.doesNotMatch(hover, /position:|transform-origin:/);
  assert.match(hover, /scale\(1\.12\)/);
  // Nothing under the hovered card changes size either.
  assert.doesNotMatch(rule('.result-card:hover .card-meta'), /padding/);
  // Edge cards: origin from a class set before the hover.
  assert.match(rule('.result-card.zoom-from-left'), /transform-origin:\s*left 18%/);
  assert.match(rule('.result-card.zoom-from-right'), /transform-origin:\s*right 18%/);
  // A short, soft transition on transform.
  const t = base.match(/transition:\s*transform\s*([\d.]+)s\s*cubic-bezier/);
  assert.ok(t && Number(t[1]) <= 0.2, base);
});

// The real _wireShelfArrows against a rail whose items hold a .result-card.
function wireRail({left = 0, right = 1000, width = 160, gap = 12, n = 8, scroll = 0} = {}) {
  const start = js.indexOf('function _wireShelfArrows(section)');
  const wire = js.slice(start, js.indexOf('\n}\n', start) + 3);
  const timers = [];
  const classSet = () => {
    const set = new Set();
    return {set, toggle: (c, on) => (on ? set.add(c) : set.delete(c)), contains: c => set.has(c),
      add: c => set.add(c), remove: c => set.delete(c)};
  };
  const items = Array.from({length: n}, (_, i) => {
    const card = {offsetWidth: width, classList: classSet()};
    return {card, classList: classSet(), querySelector: s => (s === '.result-card' ? card : null),
      getBoundingClientRect: () => {
        const l = left + i * (width + gap) - scroll;
        return {left: l, right: l + width};
      }};
  });
  const rail = {children: items, clientWidth: right - left, scrollWidth: 4000, scrollLeft: 0,
    classList: classSet(), getBoundingClientRect: () => ({left, right}),
    addEventListener() {}};
  const button = () => ({hidden: false, addEventListener() {}});
  const section = {dataset: {}, querySelector: s =>
    ({'.shelf-rail': rail, '.shelf-arrow-prev': button(), '.shelf-arrow-next': button()})[s]};
  const context = vm.createContext({AbortController,
    setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {}});
  vm.runInContext(wire + '\nthis.wire = _wireShelfArrows;', context);
  context.wire(section);
  timers.splice(0).forEach(fn => fn());
  return items.map(item => item.card.classList.set);
}

test('(a) rail edge cards are marked before the hover, from the rail bounds', () => {
  // 160 px cards, 12 px gap, rail 0..1000: card 0 starts on the left edge,
  // card 5 (860..1020) runs past the right edge, the others sit inside.
  const marks = wireRail();
  assert.ok(marks[0].has('zoom-from-left'));
  assert.ok(!marks[0].has('zoom-from-right'));
  for (const i of [1, 2, 3, 4]) {
    assert.ok(!marks[i].has('zoom-from-left') && !marks[i].has('zoom-from-right'), `card ${i}`);
  }
  assert.ok(marks[5].has('zoom-from-right'));
  // After a scroll by two cards the marks follow the cards now at the edges.
  const moved = wireRail({scroll: 2 * 172});
  assert.ok(moved[2].has('zoom-from-left'));
  assert.ok(!moved[5].has('zoom-from-right') && !moved[5].has('zoom-from-left'));
  assert.ok(moved[7].has('zoom-from-right'));
});

// ── (b) ─────────────────────────────────────────────────────────────────────
function createApp() {
  const events = {};
  const context = vm.createContext({
    URLSearchParams, AbortController,
    location: {hash: ''}, history: {length: 1},
    sessionStorage: {getItem: () => null},
    window: {addEventListener() {}},
    document: {referrer: '', getElementById: () => ({style: {}, dataset: {}, classList: {toggle() {}}}),
      querySelector: () => null, addEventListener: (name, fn) => { events[name] = fn; },
      createElement: () => ({dataset: {}, innerHTML: ''})},
    currentSource: 'streamingcommunity', _searchResults: [], _requestStatus: {},
    registerActions() {}, t: key => key, escapeHtml: String, itemYear: () => null,
    setTimeout: () => 1, clearTimeout() {},
  });
  for (const file of ['router.js', 'page-search.js']) {
    vm.runInContext(fs.readFileSync(`app/static/${file}`, 'utf8'), context);
  }
  return {context, events};
}

test('(b) a catalogue grid card zooms from the centre, like any non-edge card', () => {
  const {events} = createApp();
  const grid = {getBoundingClientRect: () => ({left: 100, right: 900})};
  const card = {
    style: {}, offsetWidth: 150, contains: () => false,
    closest: s => (s === '#search-results' ? grid : null),
    // The first column: the old hover code anchored it on the left.
    getBoundingClientRect: () => ({left: 104, right: 254}),
    classList: {contains: () => false},
  };
  events.pointerover({target: {closest: () => card}, relatedTarget: null});
  assert.equal(card.style.transformOrigin, undefined, 'no inline origin in the grid');
});

test('(b) the hover zoom is one rule shared by the rails and the catalogue grid', () => {
  // Unscoped: no #home-shelves / .shelf-item prefix restricts it to the start page.
  assert.match(css, /\n\s*\.result-card:hover\s*\{[^}]*scale\(1\.12\)/);
  assert.doesNotMatch(css, /(#home-shelves|\.shelf-item|\.shelf-rail)\s+\.result-card:hover\s*\{[^}]*scale/);
  // The catalogue renders .result-card cards into #search-results.
  assert.match(fnBody('loadCatalog'), /renderResultCards\(data\.items, container, _searchResults\.length\)/);
});

// ── (c) ─────────────────────────────────────────────────────────────────────
function fakeElement() {
  const el = {
    dataset: {}, innerHTML: '', style: {}, children: [], className: '',
    scrollWidth: 0, clientWidth: 0, scrollLeft: 0, hidden: false,
    classList: {_s: new Set(), add(n) { this._s.add(n); }, toggle(n, f) { if (f) this._s.add(n); else this._s.delete(n); },
      remove(n) { this._s.delete(n); }, contains(n) { return this._s.has(n) || el.className.split(' ').includes(n); }},
    parts: {},
    appendChild(child) { el.children.push(child); return child; },
    addEventListener() {}, insertAdjacentHTML() {}, querySelectorAll() { return []; },
    querySelector(s) { if (!el.parts[s]) el.parts[s] = fakeElement(); return el.parts[s]; },
  };
  return el;
}

function renderHome() {
  const host = fakeElement();
  const context = vm.createContext({
    URLSearchParams, AbortController, location: {hash: ''}, history: {length: 1},
    window: {addEventListener() {}},
    document: {getElementById: id => (id === 'home-shelves' ? host : null),
      querySelector: () => null, createElement: () => fakeElement()},
    currentSource: 'streamingcommunity', currentDomain: 'example.test',
    registerActions() {}, t: key => key, escapeHtml: String, itemYear: () => '2024',
    imageUrl: name => `/api/image/${name}`, setTimeout: () => 1, clearTimeout() {},
  });
  for (const file of ['router.js', 'page-search.js']) {
    vm.runInContext(fs.readFileSync(`app/static/${file}`, 'utf8'), context);
  }
  vm.runInContext('loadRequestStatuses = () => {}; applyClientFilter = () => {}', context);
  const items = n => Array.from({length: n}, (_, i) => ({id: i + 1, type: 'tv', name: `T${i}`,
    backdrop: `/b${i}.jpg`, poster: `/p${i}.jpg`}));
  context.shelves = [
    {key: 'trending', title: 'Di tendenza', items: items(3)},
    {key: 'top10', title: 'Top 10 di oggi', items: items(10)},
    {key: 'latest', title: 'Aggiunti di recente', items: items(3)},
  ];
  vm.runInContext("_homeCache[`${currentSource}:${currentDomain}`] = {shelves, stamp: null}; renderShelves()", context);
  return host.children;
}

test('(c) only the latest row steps by every card that fits and is marked as such', () => {
  const [trending, top10, latest] = renderHome();
  assert.match(latest.className, /\bshelf-latest\b/);
  assert.equal(latest.dataset.shelfStep, 'fit');
  for (const other of [trending, top10]) {
    assert.doesNotMatch(other.className, /shelf-latest/);
    assert.notEqual(other.dataset.shelfStep, 'fit');
  }
});

test('(c) the latest row posters are narrower than the Top 10 posters (60-70 %)', () => {
  const item = rule('.shelf-latest .shelf-item.shelf-item-portrait');
  assert.match(item, /flex-basis:\s*var\(--shelf-latest-w\)/);
  assert.match(item, /width:\s*var\(--shelf-latest-w\)/);
  const m = rule('.shelf-item').match(/--shelf-latest-w:\s*calc\(var\(--shelf-poster-w\) \* ([\d.]+)\)/);
  assert.ok(m, 'the --shelf-latest-w variable');
  assert.ok(Number(m[1]) >= 0.6 && Number(m[1]) <= 0.7, `factor ${m[1]}`);
  // The other portrait rows (Top 10) keep the full poster width.
  assert.match(rule('.shelf-item.shelf-item-portrait'), /width:\s*var\(--shelf-poster-w\)/);
});
