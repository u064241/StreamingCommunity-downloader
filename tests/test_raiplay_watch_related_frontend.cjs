// RaiPlay "Guarda" on the cards, and the title page's "Correlati" rail.
// "Guarda" on a RaiPlay card opens the title's public page on www.raiplay.it
// (page_url from the search/home payload): no stream, no API call. The related
// rail renders each title once: no copy to fill the carousel, no duplicate id.
// Offline: the browser globals are fakes, nothing reaches the network.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function create() {
  const actions = {}, elements = new Map(), opened = [], apiCalls = [];
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      id, value: '', dataset: {}, innerHTML: '', style: {}, hidden: true, children: [],
      classList: {toggle() {}}, querySelectorAll: () => [],
      appendChild(node) { this.children.push(node); return node; },
      replaceChildren() { this.children = []; },
    });
    return elements.get(id);
  };
  const context = vm.createContext({
    URLSearchParams, AbortController,
    location: {hash: '#/search'},
    history: {length: 1},
    sessionStorage: {getItem: () => null},
    window: {addEventListener() {}, open: (...args) => { opened.push(args); return null; }},
    document: {referrer: '', getElementById: element, querySelector: () => null,
      addEventListener() {},
      createElement: () => ({dataset: {}, innerHTML: ''})},
    currentSource: 'all', _searchResults: [], _requestStatus: {},
    registerActions: entries => Object.assign(actions, entries),
    t: key => key, escapeHtml: String, itemYear: () => null,
    setTimeout: () => 1, clearTimeout() {},
    showToast() {},
    api: {get: async (...args) => { apiCalls.push(args); throw new Error('no network in tests'); }},
  });
  const run = code => vm.runInContext(code, context);
  for (const file of ['router.js', 'page-search.js', 'page-title.js']) {
    run(fs.readFileSync(`app/static/${file}`, 'utf8'));
  }
  context._wireShelfArrows = () => () => {};
  return {run, context, actions, element, opened, apiCalls};
}

function cardsFor(app, items) {
  const cards = [];
  app.context.host = {appendChild: card => cards.push(card)};
  app.context.items = items;
  app.run('renderResultCards(items, host, 0)');
  return cards.map(card => card.innerHTML);
}

const PAGE = 'https://www.raiplay.it/programmi/docnelletuemani';

test('a RaiPlay card with its public page shows "Guarda" like StreamingCommunity', () => {
  const app = create();
  const [html] = cardsFor(app, [
    {id: 'programmi:docnelletuemani', source: 'raiplay', type: 'tv', name: 'Doc', page_url: PAGE}]);
  assert.match(html, /<button type="button" class="card-watch" data-action="search:watchPage"/);
  assert.match(html, new RegExp(`data-url="${PAGE.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')}"`));
  assert.match(html, /title="ui\.card\.watch" aria-label="ui\.card\.watch"><i class="ti ti-player-play"><\/i>/);
  assert.doesNotMatch(html, /search:watch"/, 'RaiPlay must not ask StreamingCommunity for a watch URL');
});

test('a RaiPlay film card has Riproduci and a download button that starts the download', () => {
  const app = create();
  const [html] = cardsFor(app, [
    {id: 'programmi:filmesempio', source: 'raiplay', type: 'movie', name: 'Film', page_url: 'https://www.raiplay.it/programmi/filmesempio'}]);
  assert.match(html, /class="card-watch"/);
  assert.match(html, /class="card-download"/);
  assert.match(html, /data-action="search:download"/);
});

test('video_page_url is the fallback when the card has no page_url', () => {
  const app = create();
  const video = 'https://www.raiplay.it/video/2026/01/film-esempio.html';
  const [html] = cardsFor(app, [
    {id: 'programmi:filmesempio', source: 'raiplay', type: 'movie', name: 'Film', video_page_url: video}]);
  assert.match(html, /data-url="https:\/\/www\.raiplay\.it\/video\/2026\/01\/film-esempio\.html"/);
});

test('no "Guarda" on a RaiPlay card without a www.raiplay.it page', () => {
  const app = create();
  const bad = [undefined, null, '', 'http://www.raiplay.it/programmi/x', 'https://raiplay.it/programmi/x',
    'https://www.raiplay.it.example.com/programmi/x', 'https://www.raiplay.itx/programmi/x',
    'javascript:alert(1)', '//www.raiplay.it/programmi/x', 42];
  const html = cardsFor(app, bad.map((page_url, i) =>
    ({id: `programmi:t${i}`, source: 'raiplay', type: 'tv', name: `T${i}`, page_url})));
  html.forEach((card, i) => assert.doesNotMatch(card, /card-watch/, `page_url ${String(bad[i])}`));
});

test('StreamingCommunity cards keep their own "Guarda" through the watch-url API', () => {
  const app = create();
  const [html] = cardsFor(app, [{id: 7, source: 'streamingcommunity', type: 'movie', name: 'SC'}]);
  assert.match(html, /class="card-watch" data-action="search:watch" data-title-id="7"/);
  assert.match(html, /class="card-download"/);
});

test('"Guarda" on RaiPlay opens only the public page, with no API call', () => {
  const app = create();
  app.actions['search:watchPage']({url: PAGE});
  assert.equal(app.opened.length, 1);
  assert.equal(app.opened[0][0], PAGE);
  assert.equal(app.opened[0][1], '_blank');
  assert.match(app.opened[0][2], /noopener/);
  assert.equal(app.apiCalls.length, 0);
});

test('"Guarda" on RaiPlay refuses an address outside www.raiplay.it', () => {
  const app = create();
  for (const url of ['https://example.com/', 'javascript:alert(1)', 'https://www.raiplay.it.example.com/', undefined]) {
    app.actions['search:watchPage']({url});
  }
  assert.equal(app.opened.length, 0);
  assert.equal(app.apiCalls.length, 0);
});

// ── "Correlati" ──────────────────────────────────────────────────────────────

function related(app, results, current) {
  // _searchResults and _tp are script-level `let` bindings: set them in the script.
  app.context.__results = results;
  app.context.__current = current;
  app.run('_searchResults = __results; _tp = __current; _tpRenderRelated()');
  const rail = app.element('th-related-rail');
  return rail.children.map(card => {
    const name = card.innerHTML.match(/class="card-title-text" title="([^"]*)"/);
    return name && name[1];
  });
}

const rai = (n, extra = {}) => ({id: `programmi:t${n}`, source: 'raiplay', type: 'tv', name: `T${n}`,
  page_url: `https://www.raiplay.it/programmi/t${n}`, ...extra});

// Up to 12 titles: twice the six cards of the widest screenful, so a click
// moves a whole screenful (min(fit, N - fit) = 6) without copies of the cards.
for (const count of [7, 8, 12, 13, 20]) {
  test(`"Correlati" with ${count} titles renders each title once, at most 12, no copy for the carousel`, () => {
    const app = create();
    const current = rai(99);
    const names = related(app, [current, ...Array.from({length: count}, (_, i) => rai(i))],
      {id: current.id, type: 'tv', source: 'raiplay'});
    const shown = Math.min(count, 12);
    assert.equal(names.length, shown);
    assert.deepEqual(names, Array.from({length: shown}, (_, i) => `T${i}`), 'the first titles, in order');
    assert.equal(new Set(names).size, shown, `a title is shown twice: ${names}`);
  });
}

test('"Correlati" shows one card per title when the same title is on several shelves', () => {
  const app = create();
  // The home page concatenates every shelf into _searchResults: a title in two
  // shelves ("In evidenza", "Documentari") is two entries with the same id.
  const results = [rai(1), rai(2), rai(1), rai(3), rai(2), rai(4)];
  const names = related(app, results, {id: 'programmi:t9', type: 'tv', source: 'raiplay'});
  assert.deepEqual(names, ['T1', 'T2', 'T3', 'T4']);
  // Each card still opens its own entry in _searchResults.
  const rail = app.element('th-related-rail');
  assert.deepEqual(rail.children.map(card => card.dataset.idx), ['0', '1', '3', '5']);
});

test('"Correlati" never lists the open title, even when it appears twice', () => {
  const app = create();
  const names = related(app, [rai(1), rai(2), rai(1)], {id: 'programmi:t1', type: 'tv', source: 'raiplay'});
  assert.deepEqual(names, ['T2']);
});

test('page-title.js no longer doubles the related cards', () => {
  const source = fs.readFileSync('app/static/page-title.js', 'utf8');
  assert.doesNotMatch(source, /RELATED_MAX_PER_VIEW/);
  assert.doesNotMatch(source, /_tpRelatedCards/);
});

test('a series card has Scarica when it has seasons out, never when it has none', () => {
  const app = create();
  app.context.releaseDateLabel = () => '';
  const base = {source: 'streamingcommunity', type: 'tv', name: 'Serie'};
  const html = cardsFor(app, [
    {...base, id: 1, seasons_count: 2},
    // A new season on its way: the aired ones are there to download.
    {...base, id: 2, seasons_count: 2, upcoming_seasons: [{number: 3}]},
    {...base, id: 3, seasons_count: 0},
    {...base, id: 4, seasons_count: 1, coming_soon: true},
    {...base, id: 5, seasons_count: 1, source: 'raiplay'},
  ]);
  assert.deepEqual(html.map(card => /class="card-download"/.test(card)), [true, true, false, false, true]);
  assert.deepEqual(html.map(card => /class="card-watch"/.test(card)), [true, false, false, false, false]);
});
