// Leaving a list for a title and coming back lands on the same spot, and the
// titles opened are listed per source as "Visti di recente".
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function storage() {
  const map = new Map();
  return {getItem: k => (map.has(k) ? map.get(k) : null), setItem: (k, v) => map.set(k, String(v)),
    removeItem: k => map.delete(k)};
}

function create() {
  const events = {}, actions = {}, elements = new Map(), scrolls = [], shown = [], timers = [], calls = [];
  const element = id => {
    if (!elements.has(id)) {
      elements.set(id, {id, value: '', dataset: {}, style: {}, innerHTML: '', hidden: false, children: [], top: 0,
        classList: {toggle() {}, add() {}, remove() {}}, querySelectorAll: () => [],
        querySelector() { return this.rail ||= {children: [], appendChild(c) { this.children.push(c); }}; },
        appendChild(c) { this.children.push(c); },
        getBoundingClientRect() { return {top: this.top - context.window.scrollY}; }});
    }
    return elements.get(id);
  };
  const context = vm.createContext({
    URLSearchParams, AbortController, Date, console,
    location: {hash: ''}, history: {length: 1, replaceState: (a, b, hash) => { context.location.hash = hash; }},
    localStorage: storage(), sessionStorage: storage(),
    window: {scrollY: 0, innerHeight: 900, addEventListener: (name, fn) => { (events[name] ||= []).push(fn); },
      scrollTo: ({top}) => { context.window.scrollY = top; scrolls.push(top); }},
    document: {referrer: '', documentElement: {scrollHeight: 10000}, getElementById: element,
      querySelector: () => null, createElement: () => ({dataset: {}, innerHTML: ''})},
    setTimeout: fn => timers.push(fn), clearTimeout() {},
    currentSource: 'streamingcommunity', currentDomain: 'x', currentVersion: 'v', _searchResults: [], _requestStatus: {},
    registerActions: map => Object.assign(actions, map), can: () => true,
    api: {get: async path => { calls.push(path); return {}; }, post: async path => { calls.push(path); return {}; }},
    t: key => key, escapeHtml: String, itemYear: () => null, imageUrl: String, ensureDomain: async () => {},
    scLanguage: {current: () => 'it'},
    showPage: (page, params = null) => {
      shown.push([page, params]);
      if (params) context.PAGE(page)?.apply?.(params);
      context.SET(page);
      if (page === 'search') context.searchPageEnter();
    },
  });
  const run = code => vm.runInContext(code, context);
  for (const file of ['router.js', 'page-search.js', 'recent-titles.js', 'page-title.js']) {
    run(fs.readFileSync(`app/static/${file}`, 'utf8'));
  }
  run(`PAGE = page => PAGE_HASH[page]; SET = page => { _routePage = page; }; _wireShelfArrows = () => {};
    showStartPage = () => { LOADS++; }; doSearch = showStartPage; LOADS = 0;
    loadTitlePage = route => { _routePage = 'detail'; };`);
  // What the browser does: the address changes, then hashchange names the old one.
  const go = hash => {
    const oldURL = `http://panel/${context.location.hash}`;
    context.location.hash = hash;
    events.hashchange.forEach(fn => fn({oldURL}));
  };
  const flush = () => { for (let i = 0; i < 50 && timers.length; i++) timers.shift()(); };
  return {context, run, events, actions, element, scrolls, shown, calls, timers, go, flush};
}

const HOME = '#/search?src=streamingcommunity';
const TITLE = '#/title/movie/1/a?src=streamingcommunity';

function onList(app, hash = HOME) {
  app.context.location.hash = hash;
  app.run("_routePage = 'search'; _searchResults = [{id: 1, type: 'movie', name: 'A'}]");
}

test('the list comes back as it was, at its position and without loading it again', () => {
  const app = create();
  onList(app);
  app.context.window.scrollY = 2500;
  app.go(TITLE);
  assert.equal(app.context.window.scrollY, 0, 'a title starts at its top');
  app.go(HOME);
  app.flush();
  assert.equal(app.context.window.scrollY, 2500);
  assert.equal(app.run('LOADS'), 0);
  assert.equal(app.run('_searchResults.length'), 1);
  assert.equal(app.context.history.scrollRestoration, 'manual');
});

test('each address has its own position; one never seen starts at the top', () => {
  const app = create();
  onList(app);
  app.context.window.scrollY = 800;
  app.go('#/search?src=raiplay');
  assert.equal(app.context.window.scrollY, 0);
  app.context.window.scrollY = 300;
  app.go(HOME);
  assert.equal(app.context.window.scrollY, 800);
  app.go('#/search?src=raiplay');
  assert.equal(app.context.window.scrollY, 300);
});

test('a list loaded again is followed until it is tall enough, unless the user moves', () => {
  for (const gesture of [false, true]) {
    const app = create();
    onList(app);
    app.context.window.scrollY = 5000;
    app.go(TITLE);
    app.run('_searchResults = []');           // e.g. the domain changed meanwhile
    app.context.document.documentElement.scrollHeight = 1900;
    app.go(HOME);
    assert.equal(app.run('LOADS'), 1);
    assert.equal(app.context.window.scrollY, 1000);
    if (gesture) app.events.wheel.forEach(fn => fn());
    app.context.document.documentElement.scrollHeight = 9000;
    app.flush();
    assert.equal(app.context.window.scrollY, gesture ? 1000 : 5000);
  }
});

test('a row added above the list does not shift the position', () => {
  const app = create();
  onList(app);
  app.element('home-shelves').top = 400;
  app.context.window.scrollY = 2000;
  app.go(TITLE);
  app.element('home-shelves').top = 620;
  app.go(HOME);
  assert.equal(app.context.window.scrollY, 2220);
});

test('the title page goes back to the list it was opened from, on every source', () => {
  for (const [source, hash] of [['streamingcommunity', '#/search?q=dune&src=streamingcommunity&type=movie'],
    ['raiplay', '#/search?src=raiplay&rg=commedia&rgn=Commedia'], ['streamingcommunity', '#/archive?type=tv']]) {
    for (const back of ['tp:back', 'tp:crumb-search']) {
      const app = create();
      onList(app, hash);
      if (hash.startsWith('#/archive')) app.run("_routePage = 'archive'");
      app.go(`#/title/movie/1/a?src=${source}`);
      app.go(`#/title/movie/2/b?src=${source}`);   // a related title keeps the way back
      app.context.source = source;
      app.run('_tp = {source, type: "movie"}');
      app.actions[back]();
      assert.equal(app.context.location.hash, hash);
    }
  }
});

test('the RaiPlay genre is part of the address', () => {
  const app = create();
  onList(app, '#/search?src=raiplay');
  app.context.currentSource = 'raiplay';
  app.actions['rp:genre']({genreId: 'commedia', genreName: 'Commedia'});
  assert.equal(app.context.location.hash, '#/search?src=raiplay&rg=commedia&rgn=Commedia');
  app.run('_rpGenre = null');
  app.run('routeFromHash()');
  assert.equal(app.run('_rpGenre.id + _rpGenre.name'), 'commediaCommedia');
  app.actions['rp:allGenres']();
  assert.equal(app.context.location.hash, '#/search?src=raiplay');
  app.context.location.hash = '#/search?src=raiplay&rg=../x';
  app.run('routeFromHash()');
  assert.equal(app.run('_rpGenre'), null);
});

test('recents: the last eight per source, newest first, each title once', () => {
  const app = create();
  const open = (id, source = 'streamingcommunity', name = `T${id}`) => {
    app.context.tp = {id, source, name, type: 'movie'};
    app.run('rememberRecentTitle(tp)');
  };
  for (let id = 1; id <= 10; id++) open(id);
  open('5');                                  // the address gives the id as text
  open(1, 'raiplay');
  assert.equal(app.run("recentTitles('streamingcommunity').map(i => i.id).join()"), '5,10,9,8,7,6,4,3');
  assert.equal(app.run("recentTitles('raiplay').map(i => i.id).join()"), '1');
  assert.equal(app.run("recentTitles('animeunity').length"), 0);
  open(2, 'streamingcommunity', '');
  open(2, 'unknown');
  assert.equal(app.run("recentTitles('streamingcommunity')[0].id"), '5');
  app.context.localStorage.setItem('sc.recent.raiplay', '{broken');
  assert.equal(app.run("recentTitles('raiplay').length"), 0);
});

test('an anime reopened from a bare link keeps the details saved before', () => {
  const app = create();
  app.context.tp = {id: '1-a', source: 'animeunity', name: 'A', type: 'anime', plot: 'Trama', genres: ['X'], meta: {studio: 'S'}};
  app.run('rememberRecentTitle(tp)');
  app.context.tp = {id: '1-a', source: 'animeunity', name: 'A', type: 'anime', genres: []};
  app.run('rememberRecentTitle(tp)');
  const [saved] = JSON.parse(app.context.localStorage.getItem('sc.recent.animeunity'));
  assert.deepEqual([saved.plot, saved.genres, saved.studio], ['Trama', ['X'], 'S']);
});

test('the recents row is hidden when empty or over a search, and its cards open the title', () => {
  const app = create();
  const row = app.element('recent-titles');
  app.run('renderRecentTitles()');
  assert.equal(row.hidden, true);
  app.context.tp = {id: 7, source: 'streamingcommunity', name: 'Seven', slug: 'seven', type: 'tv'};
  app.run('rememberRecentTitle(tp); renderRecentTitles()');
  assert.equal(row.hidden, false);
  assert.match(row.innerHTML, /catalog\.recentlyViewed/);
  const card = row.rail.children[0].innerHTML;
  assert.match(card, /data-action="recent:open" data-idx="0"/);
  assert.doesNotMatch(card, /card-download|card-watch/);
  app.context.location.hash = HOME;
  app.actions['recent:open']({idx: '0'});
  assert.equal(app.context.location.hash, '#/title/tv/7/seven?src=streamingcommunity');
  app.element('search-input').value = 'dune';
  app.run('renderRecentTitles()');
  assert.equal(row.hidden, true);
  app.element('search-input').value = '';
  app.context.currentSource = 'raiplay';
  app.run('renderRecentTitles()');
  assert.equal(row.hidden, true, 'another source has its own row');
});

test('a recent title can be taken off the row, and the row can be cleared', () => {
  const app = create();
  const row = app.element('recent-titles');
  for (const id of [7, 8]) {
    app.context.tp = {id, source: 'streamingcommunity', name: `T${id}`, slug: `t${id}`, type: 'tv'};
    app.run('rememberRecentTitle(tp); renderRecentTitles()');
  }
  assert.match(row.rail.children[0].innerHTML, /data-action="recent:forget" data-idx="0"/);
  assert.match(row.innerHTML, /data-action="recent:clear"/);
  app.actions['recent:forget']({idx: '0'});
  assert.equal(app.run("recentTitles('streamingcommunity').map(i => i.id).join()"), '7');
  app.actions['recent:clear']({});
  assert.equal(app.context.localStorage.getItem('sc.recent.streamingcommunity'), null);
  assert.equal(row.hidden, true);
});

test('a title is remembered once its data arrived, not when it failed', async () => {
  for (const [meta, expected] of [[{source: 'site', name: 'Film', year: '2020'}, 1], [{source: 'none'}, 0]]) {
    const app = create();
    app.context.setTimeout = fn => { fn(); };   // the metadata retries
    app.context.api.get = async path => (path.startsWith('/api/metadata') ? meta : {audio: [], subtitles: []});
    app.context.dedupeLangs = () => [];
    app.context.preferredSubSelection = () => new Set();
    app.context.libRenderTitleCard = () => {};
    app.context.showPage = () => {};
    const source = fs.readFileSync('app/static/page-title.js', 'utf8');
    app.run(source.slice(source.indexOf('async function loadTitlePage'), source.indexOf('// "Visti di recente"')));
    app.run('_tpRender = () => {}');
    await app.run("loadTitlePage({type: 'movie', id: '9', slug: 'f', source: 'streamingcommunity'})");
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(app.run("recentTitles('streamingcommunity').length"), expected);
  }
});
