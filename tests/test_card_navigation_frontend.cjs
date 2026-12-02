const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

function create() {
  const actions = {}, events = {}, elements = new Map(), pages = [];
  const element = id => {
    if (!elements.has(id)) elements.set(id, {
      value: '', dataset: {}, innerHTML: '', style: {},
      classList: {toggle() {}}, querySelectorAll: () => [],
      toggleAttribute(name, value) { this[name] = value; },
    });
    return elements.get(id);
  };
  const context = vm.createContext({
    URLSearchParams, AbortController,
    location: {hash: '#/title/anime/42?src=animeunity'},
    history: {length: 1},
    sessionStorage: {getItem: () => null},
    window: {addEventListener() {}},
    document: {referrer: '', getElementById: element, querySelector: () => null,
      addEventListener: (name, fn) => {events[name] = fn;},
      createElement: () => ({dataset: {}, innerHTML: ''})},
    currentSource: 'streamingcommunity', _searchResults: [], _requestStatus: {},
    registerActions: entries => Object.assign(actions, entries),
    t: key => key, escapeHtml: String, itemYear: () => null,
    setTimeout: () => 1, clearTimeout() {},
    showPage: (name, params) => {pages.push(name); context.PAGE_HASH_SEARCH(params);},
  });
  const run = code => vm.runInContext(code, context);
  for (const file of ['router.js', 'page-search.js', 'page-title.js']) {
    run(fs.readFileSync(`app/static/${file}`, 'utf8'));
  }
  context.PAGE_HASH_SEARCH = params => {
    context.routeParams = params;
    run('PAGE_HASH.search.apply(routeParams)');
  };
  return {run, context, actions, events, element, pages};
}

for (const action of ['tp:crumb-search', 'tp:crumb-kind']) {
  test(`${action} preserves AnimeUnity through actual hash routing`, () => {
    const app = create();
    app.run("_tp = {type:'anime', source:'animeunity'}");
    app.actions[action]({kind: 'anime'});
    assert.equal(app.context.location.hash, '#/search?src=animeunity');
    app.run('routeFromHash()');
    assert.equal(app.context.currentSource, 'animeunity');
    assert.deepEqual(app.pages, ['search']);
  });
}

test('AnimeUnity keeps the dubbed variant when a card URL is reopened', () => {
  const app = create();
  const routes = [];
  app.context.loadTitlePage = route => routes.push(route);
  app.context.location.hash = app.run("titleHash({type:'anime',id:'112-black-clover',language:'ita'})");
  app.run('routeFromHash()');
  assert.equal(routes[0].source, 'animeunity');
  assert.equal(routes[0].language, 'ita');
  app.run("_tp={type:'anime',source:'animeunity',id:'112-black-clover',animeLanguage:'jpn'}");
  app.run('routeFromHash()');
  assert.equal(routes.length, 2, 'changing the variant reloads its episodes');
});

test('AnimeUnity download context uses the actual video language rather than an Italian default', async () => {
  const app = create();
  app.context.api = {get: async () => [{id: 10242, number: '1', language: 'jpn'}]};
  app.context._tpRenderEpisodes = () => {};
  app.run("_tp={type:'anime',source:'animeunity',id:'112-black-clover',name:'Black Clover',audio:[],subs:[]}");
  await app.run('_tpLoadAnime(0)');
  assert.equal(app.run('_animeCtx.language'), 'jpn');
  assert.equal(app.run('_animeCtx.audioLangs.join()'), 'jpn');
});

test('kind breadcrumb preserves the StreamingCommunity film filter', () => {
  const app = create();
  app.run("_tp = {type:'movie', source:'streamingcommunity'}");
  app.actions['tp:crumb-kind']({kind: 'movie'});
  app.run('routeFromHash()');
  assert.equal(app.context.currentSource, 'streamingcommunity');
  assert.equal(app.run('_kindFilter'), 'movie');
});

test('back from a directly opened anime retains its source', () => {
  const app = create();
  app.run("_tp = {type:'anime', source:'animeunity'}; tpBack()");
  app.run('routeFromHash()');
  assert.equal(app.context.currentSource, 'animeunity');
});

test('AnimeUnity uses its wide artwork and falls back to a complete poster', () => {
  const app = create(), cards = [];
  app.context.host = {appendChild: card => cards.push(card)};
  app.run(`renderResultCards([
    {id:1,type:'anime',name:'Wide',poster:'https://img.test/poster',backdrop:'https://img.test/banner'},
    {id:2,type:'anime',name:'Poster only',poster:'https://img.test/poster'}
  ],host,0)`);
  assert.match(cards[0].innerHTML, /poster-wrap has-backdrop/);
  assert.match(cards[0].innerHTML, /poster-main[^>]*src="https:\/\/img.test\/banner"/);
  assert.doesNotMatch(cards[0].innerHTML, /class="poster-backdrop"/);
  assert.match(cards[1].innerHTML, /poster-wrap poster-fallback/);
  assert.match(cards[1].innerHTML, /poster-main[^>]*src="https:\/\/img.test\/poster"/);
});

// 2026-12-02: the edge origin is no longer measured on hover (that layout read
// delayed the zoom). The rail marks its edge cards with zoom-from-left/right
// after a scroll or resize (_wireShelfArrows, markEdges), including after
// horizontal scrolling: tests/test_card_zoom_latest_frontend.cjs. The hover
// itself must leave the card's style alone.
test('hover enlarges edge cards inward, including after horizontal scrolling', () => {
  const app = create();
  const rail = {getBoundingClientRect: () => { throw new Error('layout read on hover'); }};
  const card = {
    dataset: {}, style: {}, offsetWidth: 190, contains: () => false,
    closest: selector => selector === '.shelf-rail' ? rail : null,
    getBoundingClientRect: () => { throw new Error('layout read on hover'); },
  };
  app.events.pointerover({target: {closest: () => card}, relatedTarget: null});
  assert.deepEqual(card.style, {});
  const js = fs.readFileSync('app/static/page-search.js', 'utf8');
  assert.match(js, /classList\.toggle\('zoom-from-left', fromLeft\)/);
});

test('wide AnimeUnity backdrops fill the 16:9 artwork frame', () => {
  const css = fs.readFileSync('app/static/css/pages.css', 'utf8');
  assert.match(css, /\.poster-wrap\.has-backdrop \.poster-main\s*\{[\s\S]*?object-fit:\s*cover/);
  assert.match(css, /\.poster-wrap\.poster-fallback img\s*\{[\s\S]*?object-fit:\s*contain/);
});

test('layout keeps artwork contained and reserves rail snap/hover space', () => {
  const css = fs.readFileSync('app/static/css/pages.css', 'utf8');
  const rule = selector => css.slice(css.indexOf(selector)).split('}')[0];
  assert.match(rule('.poster-wrap img {'), /position: absolute/);
  assert.match(rule('.poster-wrap img {'), /object-fit: contain/);
  // No side inset: the rail clips at its padding box, and an inset showed a
  // slice of the previous card after every arrow click (test_shelf_arrows_wrap).
  assert.match(rule('.shelf-rail {'), /scroll-padding-inline: 0;/);
  assert.match(rule('.shelf-rail {'), /padding: 32px 0 20px/);
  assert.match(rule('.shelf-rail-wrap {'), /margin-inline: 0/);
  assert.doesNotMatch(css, /\.th-related \.shelf-rail\s*\{[^}]*padding-left: 0/);
});

// A "Correlati" card on a title page opens another title through openTitle.
// That used to overwrite the way back with the first title's address, so the
// search page no longer recognised it (the hashes differ): the results and the
// scroll position were lost and the search went to the source again.
test('a related card keeps the way back to the search that led to the titles', () => {
  const app = create();
  const storage = new Map();
  app.context.sessionStorage = {
    getItem: key => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, String(value)),
    removeItem: key => storage.delete(key),
  };
  app.context.window.scrollY = 300;
  app.context.location.hash = '#/search?q=matrix';
  app.context._searchResults = [{id: 1, type: 'tv', name: 'A'}, {id: 2, type: 'tv', name: 'B'}];
  app.run('openTitle(0)');
  assert.match(app.context.location.hash, /^#\/title\//);
  app.run('openTitle(1)');
  const saved = JSON.parse(storage.get('sc.search.return'));
  assert.equal(saved.hash, '#/search?q=matrix');
  assert.equal(saved.y, 300);
  assert.equal(saved.results.length, 2);
});
