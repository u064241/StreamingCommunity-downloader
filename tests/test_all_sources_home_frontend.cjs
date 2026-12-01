// "Tutte le fonti" is gone from the panel: each source has its own view and
// StreamingCommunity is the default. The backend still answers source=all
// (tests/test_home_all.py, MCP search), but the UI never asks for it, and an
// old address or bookmark carrying src=all opens StreamingCommunity.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function create(source) {
  function node() {
    const children = [], selectors = new Map(), classes = new Set();
    return {
      children, dataset: {}, innerHTML: '', value: '', style: {},
      classList: {
        toggle(name, on) { if (on) classes.add(name); else classes.delete(name); },
        contains: name => classes.has(name),
      },
      appendChild(child) { children.push(child); },
      insertAdjacentHTML(_, html) { this.innerHTML += html; },
      querySelector(selector) {
        if (!selectors.has(selector)) selectors.set(selector, node());
        return selectors.get(selector);
      },
    };
  }
  const nodes = new Map();
  const byId = id => { if (!nodes.has(id)) nodes.set(id, node()); return nodes.get(id); };
  const pages = {};
  const context = vm.createContext({
    AbortController,
    document: {addEventListener() {}, createElement: node, getElementById: byId},
    window: {addEventListener() {}}, currentSource: source, currentDomain: 'source.test',
    sessionStorage: {getItem: () => null, setItem() {}, removeItem() {}},
    _searchResults: [], _requestStatus: {}, t: key => key,
    escapeHtml: value => String(value).replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;'),
    itemYear: () => null, registerActions() {}, registerPageHash(page, spec) { pages[page] = spec; },
    can: () => false, loadRequestStatuses() {}, ensureDomain: async () => {},
    api: {get() { throw new Error('unexpected fetch'); }},
  });
  vm.runInContext(fs.readFileSync('app/static/page-search.js', 'utf8'), context);
  context._renderHeroArt = () => {};
  context._wireShelfArrows = () => () => {};
  context.applyClientFilter = () => {};
  context._rerunSearch = () => {};
  context.syncHash = () => {};
  return {context, pages, byId, run: code => vm.runInContext(code, context)};
}

test('the panel starts on StreamingCommunity, not on "Tutte le fonti"', () => {
  const app = fs.readFileSync('app/static/app.js', 'utf8');
  assert.match(app, /let currentSource = 'streamingcommunity';/);
});

test('the source selector has no "Tutte le fonti" button; StreamingCommunity is active', () => {
  const html = fs.readFileSync('app/templates/index.html', 'utf8');
  assert.doesNotMatch(html, /id="src-all"|data-source="all"|search\.allSources/);
  assert.match(html, /class="source-btn active" id="src-sc"[^>]*data-source="streamingcommunity"/);
  for (const id of ['src-sc', 'src-au', 'src-rai']) assert.match(html, new RegExp(`id="${id}"`));
});

test('no frontend code asks for source=all any more', () => {
  for (const file of fs.readdirSync('app/static').filter(name => name.endsWith('.js'))) {
    const code = fs.readFileSync(`app/static/${file}`, 'utf8');
    assert.doesNotMatch(code, /src-all|currentSource === 'all'|currentSource !== 'all'|src === 'all'/, file);
  }
});

test('the start page asks /api/home for the chosen source only', async () => {
  const app = create('streamingcommunity');
  app.context._cancelCatalogWork = () => {};
  app.context._setStartPageVisible = () => {};
  app.context.renderHomeExtras = () => {};
  const asked = [];
  app.context.api.get = async (path, params) => {
    asked.push([path, params.source]);
    return {shelves: [{key: 'trending', title: 'Di tendenza', items: []}]};
  };
  await app.context.showStartPage();
  assert.deepEqual(asked, [['/api/home', 'streamingcommunity']]);
});

for (const src of ['all', undefined, '', 'bogus']) {
  test(`an address with src=${src} opens StreamingCommunity`, () => {
    const app = create('streamingcommunity');
    app.context.renderSearchFilters = () => {};
    app.pages.search.apply({src});
    assert.equal(app.run('currentSource'), 'streamingcommunity');
    assert.equal(app.byId('src-sc').classList.contains('active'), true);
  });
}

for (const src of ['streamingcommunity', 'animeunity', 'raiplay']) {
  test(`an address with src=${src} keeps its own source`, () => {
    const app = create('streamingcommunity');
    app.context.renderSearchFilters = () => {};
    app.pages.search.apply({src});
    assert.equal(app.run('currentSource'), src);
  });
}

test('a stale "all" handed to setSource lands on StreamingCommunity', () => {
  const app = create('animeunity');
  app.context.renderSearchFilters = () => {};
  app.context._setMoreVisible = () => {};
  app.context.setSource('all');
  assert.equal(app.run('currentSource'), 'streamingcommunity');
  assert.equal(app.byId('src-sc').classList.contains('active'), true);
  assert.equal(app.byId('src-au').classList.contains('active'), false);
});

test('a single-source home keeps its own title untouched', () => {
  const app = create('animeunity');
  app.context.shelves = [{key: 'latest', title: 'Ultimi episodi', items: []}];
  app.run('_homeCache[`${currentSource}:${currentDomain}`] = {shelves}; renderShelves();');
  assert.match(app.byId('home-shelves').children[0].innerHTML, /<div class="shelf-title"><span data-catalog-label="Ultimi episodi">/);
});
