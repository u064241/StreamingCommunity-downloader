// Anime card artwork: AnimeUnity sends absolute URLs (fixtures 2026-11-18,
// img.animeunity.cx). A value that is not absolute is not a StreamingCommunity
// file name, so it must never be sent to /api/image, and a wide backdrop that
// fails to load must give way to the poster instead of the placeholder.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const core = fs.readFileSync('app/static/core.js', 'utf8');
const coreArtwork = core.slice(core.indexOf('function imageUrl('), core.indexOf('// ── Delegated actions'));

function node() {
  const children = [], selectors = new Map();
  return {
    children, dataset: {}, innerHTML: '', value: '', style: {},
    appendChild(child) { children.push(child); },
    insertAdjacentHTML(_, html) { this.innerHTML += html; },
    querySelector(selector) {
      if (!selectors.has(selector)) selectors.set(selector, node());
      return selectors.get(selector);
    },
  };
}

function create() {
  const host = node();
  const context = vm.createContext({
    AbortController,
    document: {addEventListener() {}, createElement: node, getElementById: () => host},
    window: {addEventListener() {}, IMAGE_GEN: '3'}, currentSource: 'animeunity', currentDomain: '',
    _searchResults: [], _requestStatus: {}, t: key => key,
    escapeHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;'),
    itemYear: () => null, registerActions() {}, registerPageHash() {}, loadRequestStatuses() {},
    api: {get() { throw new Error('Rendering must not fetch metadata'); }},
  });
  vm.runInContext(coreArtwork, context);
  vm.runInContext(fs.readFileSync('app/static/page-search.js', 'utf8'), context);
  return {context, host};
}

function render(item) {
  const app = create();
  app.context.renderResultCards([item], app.host, 0);
  return app.host.children[0].innerHTML;
}

test('anime with a relative or root-relative poster never asks /api/image', () => {
  for (const poster of ['anime/cover.jpg', 'cover.jpg', '/anime/cover.jpg']) {
    const html = render({id: 1, name: 'Anime', type: 'anime', poster});
    assert.doesNotMatch(html, /\/api\/image/, poster);
    assert.doesNotMatch(html, /<img/, poster);
    assert.match(html, /class="poster-noimg" style=""/, poster);
  }
});

test('anime with no poster renders the placeholder', () => {
  const html = render({id: 2, name: 'Anime', type: 'anime', poster: '', backdrop: ''});
  assert.doesNotMatch(html, /<img|\/api\/image/);
  assert.match(html, /class="poster-noimg" style=""/);
});

test('anime absolute poster is used as is', () => {
  const poster = 'https://img.animeunity.cx/anime/bx97940-fyh8o7gNbha0.png';
  const html = render({id: 3, name: 'Anime', type: 'anime', poster});
  assert.match(html, new RegExp(`class="poster-main" src="${poster.replaceAll('.', '\\.')}"`));
  assert.doesNotMatch(html, /\/api\/image/);
});

test('anime relative backdrop is skipped and the absolute poster is shown', () => {
  const poster = 'https://img.animeunity.cx/anime/p.jpg';
  const html = render({id: 4, name: 'Anime', type: 'anime', poster, backdrop: 'cover.png'});
  assert.match(html, /poster-wrap poster-fallback/);
  assert.match(html, /class="poster-main" src="https:\/\/img\.animeunity\.cx\/anime\/p\.jpg"/);
  assert.doesNotMatch(html, /\/api\/image|cover\.png/);
});

test('anime absolute backdrop keeps the poster as its load-failure fallback', () => {
  const html = render({id: 5, name: 'Anime', type: 'anime',
    poster: 'https://img.animeunity.cx/anime/p.jpg', backdrop: 'https://img.animeunity.cx/anime/c.png'});
  assert.match(html, /poster-wrap has-backdrop/);
  assert.match(html, /class="poster-main" src="https:\/\/img\.animeunity\.cx\/anime\/c\.png"/);
  assert.match(html, /data-fallback="https:\/\/img\.animeunity\.cx\/anime\/p\.jpg"/);
});

test('a failed backdrop falls back to the poster before the placeholder', () => {
  const app = create();
  const classes = new Set(['poster-wrap', 'has-backdrop']);
  const placeholder = {style: {}};
  const wrap = {
    classList: {add: c => classes.add(c), remove: c => classes.delete(c)},
    querySelector: s => (s === '.poster-noimg' ? placeholder : null),
  };
  let removed = false;
  const img = {dataset: {fallback: 'https://img.animeunity.cx/anime/p.jpg'}, src: 'https://img.animeunity.cx/anime/c.png',
    closest: () => wrap, remove() { removed = true; }};
  app.context.posterError(img);
  assert.equal(img.src, 'https://img.animeunity.cx/anime/p.jpg');
  assert.equal(img.dataset.fallback, undefined);
  assert.equal(removed, false);
  assert.equal(placeholder.style.display, undefined);
  assert.ok(classes.has('poster-fallback') && !classes.has('has-backdrop'));
  // The poster fails too: now the placeholder.
  app.context.posterError(img);
  assert.equal(removed, true);
  assert.equal(placeholder.style.display, 'flex');
});

test('StreamingCommunity bare file names still go through /api/image', () => {
  const app = create();
  app.context.currentSource = 'streamingcommunity';
  app.context.renderResultCards([{id: 6, name: 'Film', type: 'movie', poster: 'abc.webp'}], app.host, 0);
  assert.match(app.host.children[0].innerHTML, /src="\/api\/image\/abc\.webp\?g=3"/);
});

test('core posterUrl: anime non-absolute is empty, absolute kept, SC file via /api/image', () => {
  const app = create();
  const posterUrl = app.context.posterUrl;
  assert.equal(posterUrl({type: 'anime', poster: 'cover.jpg'}), '');
  assert.equal(posterUrl({type: 'anime', poster: '/anime/cover.jpg'}), '');
  assert.equal(posterUrl({type: 'anime', poster: 'https://img.animeunity.cx/anime/p.jpg'}),
    'https://img.animeunity.cx/anime/p.jpg');
  assert.equal(posterUrl({type: 'tv', poster: 'abc.webp'}), '/api/image/abc.webp?g=3');
});
