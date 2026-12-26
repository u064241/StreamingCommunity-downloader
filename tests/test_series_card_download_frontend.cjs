// Scarica on a series card queues every season through the title page's own
// call, named after the title page's year (issue #21).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function create({meta = {source: 'site', name: 'Serie', year: '2019'}, confirm = true, allowed = true} = {}) {
  const gets = [], posts = [], toasts = [], actions = {};
  const context = vm.createContext({
    URLSearchParams, AbortController, setTimeout, clearTimeout,
    location: {hash: ''}, history: {length: 1}, window: {addEventListener() {}},
    document: {getElementById: () => null, querySelector: () => null},
    currentSource: 'streamingcommunity', currentVersion: 'v1',
    registerActions: map => Object.assign(actions, map), registerPageHash() {},
    api: {get: async (path, params) => { gets.push([path, params]); return meta; },
          post: async (path, body) => { posts.push([path, body]); return {count: 12}; }},
    t: (key, vars) => (vars ? `${key} ${JSON.stringify(vars)}` : key), escapeHtml: String,
    errText: e => e.message, showToast: (text, kind) => toasts.push([text, kind]),
    can: () => allowed, scConfirm: async () => confirm, ensureDomain: async () => {},
    scLanguage: {current: () => 'it'}, itemYear: () => '2026',
  });
  const run = code => vm.runInContext(code, context);
  for (const file of ['router.js', 'page-search.js', 'page-title.js']) {
    run(fs.readFileSync(`app/static/${file}`, 'utf8'));
  }
  context.item = {id: 7, type: 'tv', name: 'Serie', slug: 'serie', seasons_count: 3, last_air_date: '2026-01-01'};
  run('_searchResults = [item]');
  return {run, context, gets, posts, toasts, click: () => run('downloadCardItem(_searchResults[0])')};
}

test('queues the whole series with the premiere year, skipping what is owned', async () => {
  const app = create();
  await app.click();
  assert.equal(app.gets[0][0], '/api/metadata/tv/7');
  assert.equal(app.posts.length, 1);
  const [path, body] = app.posts[0];
  assert.equal(path, '/api/download/series');
  assert.deepEqual(JSON.parse(JSON.stringify(body)), {
    source: 'streamingcommunity', tv_id: 7, slug: 'serie', tv_name: 'Serie', year: '2019',
    audio_languages: ['ita'], subtitle_languages: ['ita', 'eng'], scheduled_at: null, only_missing: true,
  });
});

test('refused, unreadable or clicked twice: no extra download', async () => {
  const refused = create({confirm: false});
  await refused.click();
  assert.equal(refused.posts.length + refused.gets.length, 0);

  const unreadable = create({meta: {source: 'none'}});
  await unreadable.click();
  assert.equal(unreadable.posts.length, 0);
  assert.equal(unreadable.toasts[0][1], 'danger');

  const twice = create();
  await Promise.all([twice.click(), twice.click()]);
  assert.equal(twice.posts.length, 1);
});

test('a series with no season out queues nothing; without permission the title page opens', async () => {
  const app = create();
  app.context.item.seasons_count = 0;
  await app.click();
  assert.equal(app.posts.length + app.gets.length, 0);

  const requester = create({allowed: false});
  await requester.click();
  assert.equal(requester.posts.length, 0);
  assert.match(requester.context.location.hash, /tv\/7/);
});

test('an In arrivo series with aired seasons keeps Scarica, which opens its title page', () => {
  const app = create();
  const upcoming = {id: 15021, type: 'tv', seasons_count: 3, coming_soon: false,
    upcoming_seasons: [{number: 3, release_date: '2027-01-07'}]};
  const attrs = JSON.parse(JSON.stringify(app.run(`_cardDownloadAttrs(${JSON.stringify(upcoming)}, 4, 'streamingcommunity')`)));
  assert.deepEqual(attrs, {action: 'search:open', idx: '4'});
  const plain = JSON.parse(JSON.stringify(app.run(`_cardDownloadAttrs({id: 1, type: 'tv', seasons_count: 2}, 0, 'streamingcommunity')`)));
  assert.deepEqual(plain, {action: 'search:download', idx: '0'});
});

test('an In arrivo film or a series with no season out gets no Scarica', () => {
  const app = create();
  assert.equal(app.run(`_cardDownloadAttrs({id: 2, type: 'movie', coming_soon: true}, 0, 'streamingcommunity')`), null);
  assert.equal(app.run(`_cardDownloadAttrs({id: 3, type: 'tv', seasons_count: 0, coming_soon: true}, 0, 'streamingcommunity')`), null);
  assert.equal(app.run(`_cardDownloadAttrs({id: 4, type: 'tv', seasons_count: 0, upcoming_seasons: [{number: 1}]}, 0, 'streamingcommunity')`), null);
});

test('a RaiPlay card has a download button that opens its title page; In arrivo gets none', () => {
  const app = create();
  const title = {id: 'programmi:doccelebrationshow', type: 'tv', seasons_count: 1};
  assert.deepEqual(JSON.parse(JSON.stringify(app.run(`_cardDownloadAttrs(${JSON.stringify(title)}, 2, 'raiplay')`))),
    {action: 'search:open', idx: '2'});
  assert.equal(app.run(`_cardDownloadAttrs({id: 'x', type: 'movie', coming_soon: true}, 0, 'raiplay')`), null);
  // A film downloads from the card, as on StreamingCommunity.
  const film = {id: 'programmi:film', type: 'movie', page_url: 'https://www.raiplay.it/programmi/film'};
  assert.deepEqual(JSON.parse(JSON.stringify(app.run(`_cardDownloadAttrs(${JSON.stringify(film)}, 3, 'raiplay')`))),
    {action: 'search:download', idx: '3'});
  assert.equal(app.run(`_cardDownloadAttrs({id: 'x', type: 'movie'}, 0, 'raiplay')`), null, 'no page, no button');
});
