// Top 10 numeral and hover preview of the start page rails.
// (a) the Top 10 numeral is outline only: transparent fill, themed stroke;
// (b) the preview is built from the payload fields alone and opening it makes
//     no request (no fetch, no api call);
// (c) rendering the cards creates no preview: it exists only after a hover;
// (d) it shows only where a fine pointer can hover (CSS and script agree).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const css = fs.readFileSync('app/static/css/pages.css', 'utf8').replace(/\r\n/g, '\n');
const HOVER_MEDIA = '@media (hover: hover) and (pointer: fine)';

function rule(selector, text = css) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = text.match(new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`));
  return m ? m[1] : '';
}

function fakeElement() {
  const classes = new Set();
  const el = {
    dataset: {}, innerHTML: '', style: {}, hidden: false, className: '',
    attributes: {}, listeners: {}, offsetHeight: 260, parentNode: null,
    classList: {
      add: c => classes.add(c), remove: c => classes.delete(c),
      contains: c => classes.has(c),
    },
    setAttribute(name, value) { el.attributes[name] = String(value); },
    getAttribute(name) { return el.attributes[name] ?? null; },
    addEventListener(type, fn) { el.listeners[type] = fn; },
    contains: () => false,
    appendChild(child) { return child; },
    insertAdjacentHTML() {}, querySelector: () => null, querySelectorAll: () => [],
  };
  return el;
}

function create({hover = true} = {}) {
  const calls = {fetch: 0, api: 0, createElement: 0};
  const timers = [];
  const escapeHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const context = vm.createContext({
    URLSearchParams, AbortController,
    location: {hash: ''}, history: {length: 1},
    window: {
      addEventListener() {}, innerHeight: 900,
      matchMedia: query => ({matches: hover && query === '(hover: hover) and (pointer: fine)'}),
    },
    document: {
      getElementById: () => null, querySelector: () => null,
      createElement: () => { calls.createElement++; return fakeElement(); },
      documentElement: {lang: 'it'},
    },
    fetch: () => { calls.fetch++; return Promise.resolve({}); },
    api: {get: () => { calls.api++; return Promise.resolve({}); },
          post: () => { calls.api++; return Promise.resolve({}); }},
    currentSource: 'streamingcommunity', currentDomain: 'example.test',
    registerActions() {}, t: (key, vars) => (vars && vars.date ? `${key} ${vars.date}` : key), escapeHtml, itemYear: () => null,
    imageUrl: name => `/api/image/${name}?g=0`,
    setTimeout: fn => { timers.push(fn); return timers.length; }, clearTimeout() {},
  });
  const run = code => vm.runInContext(code, context);
  for (const file of ['router.js', 'page-search.js']) {
    run(fs.readFileSync(`app/static/${file}`, 'utf8'));
  }
  run('loadRequestStatuses = () => {}; applyClientFilter = () => {}');
  // The coming-soon date line uses the same helper as the card badge (app.js).
  run(fs.readFileSync('app/static/app.js', 'utf8').match(/function releaseDateLabel\(iso\) \{[\s\S]*?\r?\n\}\r?\n/)[0]);
  const flush = () => { while (timers.length) timers.shift()(); };
  return {run, context, calls, timers, flush};
}

// One rail card as the hover handlers see it: the rail, its wrap, the card's
// holder (.shelf-item) and the artwork the card shows.
function fakeCard(idx, {source = 'streamingcommunity'} = {}) {
  const wrap = fakeElement();
  wrap.getBoundingClientRect = () => ({left: 0, right: 1000, top: 100, bottom: 400, width: 1000});
  wrap.appendChild = child => { child.parentNode = wrap; return child; };
  const rail = {
    getBoundingClientRect: () => ({left: 52, right: 948, top: 100, bottom: 400, width: 896}),
    classList: {contains: () => false},
  };
  const holder = {
    dataset: {source},
    getBoundingClientRect: () => ({left: 100, right: 340, top: 132, bottom: 320}),
  };
  const image = {getAttribute: name => (name === 'src' ? '/api/image/backdrop.jpg?g=0' : null)};
  const card = {
    dataset: {idx: String(idx)}, isConnected: true, offsetWidth: 240,
    getAttribute: name => (name === 'data-action' ? 'search:open' : null),
    contains: () => false,
    matches: selector => selector === ':hover',
    querySelector: selector => ({
      '.poster-main': image, '.poster-wrap.has-backdrop': {}, '.poster-wrap': {offsetHeight: 135},
    }[selector] || null),
  };
  card.closest = selector => ({
    '.shelf-rail-wrap': wrap, '.shelf-rail': rail, '.shelf-item': holder,
    '#home-shelves .shelf-rail .result-card': card,
  }[selector] || null);
  const event = {target: {closest: s => card.closest(s)}, relatedTarget: null, pointerType: 'mouse'};
  return {card, wrap, event};
}

const series = {
  id: 7, type: 'tv', name: 'Serie <prova>', score: '8.46', release_date: '2022-11-13',
  last_air_date: '2025-01-01', seasons_count: 4, age: 18,
  backdrop: 'backdrop.jpg', poster: 'poster.jpg', plot: 'TRAMA-NON-NEL-PANNELLO',
};
const movie = {id: 9, type: 'movie', name: 'Film', score: 7, last_air_date: '2019-03-01', age: 14};

test('(a) the Top 10 numeral is outline only, stroked with a theme colour', () => {
  const body = rule('.shelf-item-ranked .rank-number');
  assert.match(body, /-webkit-text-fill-color:\s*transparent/);
  assert.match(body, /(?:^|\n|;)\s*color:\s*transparent/);
  assert.match(body, /-webkit-text-stroke:\s*\d+px\s+var\(--rank-stroke\)/);
  // The stroke follows the theme's muted text, not a fixed colour.
  assert.match(rule('.shelf-item.shelf-item-ranked'), /--rank-stroke:[^;]*var\(--text-muted\)/);
  // Behind the card: the card paints over the numeral.
  assert.match(body, /z-index:\s*0/);
  assert.match(rule('.shelf-item-ranked .result-card'), /z-index:\s*1/);
});

test('(b) the preview holds only payload fields and opens without any request', () => {
  const app = create();
  app.context.list = [series];
  app.run('_searchResults = list');
  const {card, wrap, event} = fakeCard(0);
  app.context.ev = event;
  app.run('_onCardPreviewOver(ev)');
  assert.equal(app.run('_cardPreviewEl'), null, 'nothing opens before the hover delay');
  app.flush();
  const panel = app.run('_cardPreviewEl');
  assert.ok(panel, 'the preview opened after the delay');
  assert.equal(panel.hidden, false);
  assert.equal(panel.parentNode, wrap, 'the panel lives in the rail wrap');
  const html = panel.innerHTML;
  assert.match(html, /<span class="cp-score">title\.ratingValue<\/span>/);
  assert.match(html, />2022</);
  assert.match(html, /title\.seasonCount/);
  assert.match(html, />18\+</);
  assert.match(html, /<div class="cp-title" title="[^"]+">[^<]+<\/div>/, "the panel repeats the title");
  assert.match(html, /src="\/api\/image\/backdrop\.jpg\?g=0"/, 'the artwork the card already shows');
  assert.doesNotMatch(html, /TRAMA-NON-NEL-PANNELLO/);
  assert.doesNotMatch(html, /cp-genres/, 'no genres in a StreamingCommunity row');
  // Same actions as the card.
  assert.equal(panel.getAttribute('data-action'), 'search:open');
  assert.equal(panel.dataset.idx, '0');
  assert.match(html, /data-action="search:watch" data-title-id="7"/);
  assert.doesNotMatch(html, /search:download/, 'Scarica is for films only');
  assert.match(html, /<button type="button" class="cp-btn" disabled/, 'inert placeholder');
  // Inside the rail: never over the arrow gutters.
  const left = parseFloat(panel.style.left), width = parseFloat(panel.style.width);
  assert.ok(left >= 52 && left + width <= 948, `left ${left} width ${width}`);
  assert.equal(app.calls.fetch, 0);
  assert.equal(app.calls.api, 0);
  // Leaving the card for elsewhere closes it.
  app.context.out = {target: event.target, relatedTarget: null};
  app.run('_closeCardPreview()');
  assert.equal(panel.hidden, true);
  assert.equal(card.isConnected, true);
});

// A portrait card (Top 10, "Aggiunti di recente": 160 x 240 px poster) opens
// the same size of panel as a 16:9 card, on its landscape backdrop.
test('(b) a portrait card opens a full-size preview on its backdrop', () => {
  const app = create();
  app.context.list = [series];
  app.run('_searchResults = list');
  const {card, event} = fakeCard(0);
  card.offsetWidth = 160;
  const image = {getAttribute: name => ({src: '/api/image/poster.jpg?g=0',
    'data-wide': '/api/image/backdrop.jpg?g=0'}[name] ?? null)};
  card.querySelector = selector => ({
    '.poster-main': image, '.poster-wrap.has-backdrop': {}, '.poster-wrap': {offsetHeight: 240},
  }[selector] || null);
  app.context.ev = event;
  app.run('_onCardPreviewOver(ev)');
  app.flush();
  const panel = app.run('_cardPreviewEl');
  assert.equal(parseFloat(panel.style.width), 360, 'as wide as on a 240 px card');
  assert.match(panel.innerHTML, /class="cp-art is-cover"><img src="\/api\/image\/backdrop\.jpg\?g=0"/);
  const left = parseFloat(panel.style.left);
  assert.ok(left >= 52 && left + 360 <= 948, `left ${left}`);
});

test('(b) a film preview carries the card download and payload genres when present', () => {
  const app = create();
  app.context.list = [movie, {...series, id: 8, source: 'animeunity', type: 'anime',
                              seasons_count: undefined, genres: ['Azione', 'Drammatico']}];
  app.run('_searchResults = list');
  const film = fakeCard(0);
  app.context.ev = film.event;
  app.run('_onCardPreviewOver(ev)');
  app.flush();
  let html = app.run('_cardPreviewEl.innerHTML');
  assert.match(html, /data-action="search:download" data-idx="0"/);
  assert.match(html, />2019</);
  assert.doesNotMatch(html, /stagion/);
  app.run('_closeCardPreview()');
  const anime = fakeCard(1, {source: 'animeunity'});
  app.context.ev = anime.event;
  app.run('_onCardPreviewOver(ev)');
  app.flush();
  html = app.run('_cardPreviewEl.innerHTML');
  assert.match(html, /cp-genres"><span>Azione<\/span><span>Drammatico<\/span>/);
  assert.doesNotMatch(html, /search:watch|search:download/);
  assert.equal(app.calls.fetch + app.calls.api, 0);
});

test('(c) rendering cards creates no preview', () => {
  const app = create();
  const cards = [];
  app.context.rail = {appendChild: card => cards.push(card)};
  app.context.list = Array.from({length: 10}, (_, i) => ({...series, id: i + 1}));
  app.run("_searchResults = list; renderResultCards(list, rail, 0, 'shelf-item', {ranked: true})");
  app.run("renderResultCards(list, rail, 10, 'shelf-item')");
  assert.equal(cards.length, 20);
  assert.equal(app.calls.createElement, 20, 'one element per card, no preview');
  assert.equal(app.run('_cardPreviewEl'), null);
  cards.forEach(card => {
    assert.doesNotMatch(card.innerHTML, /card-preview|cp-/);
    assert.equal(card.dataset.source, 'streamingcommunity');
  });
  assert.equal(app.calls.fetch + app.calls.api, 0);
});

test('(d) the preview shows only with a fine pointer that can hover', () => {
  // CSS: hidden by default, shown only inside the hover/fine media query.
  assert.match(rule('.card-preview'), /display:\s*none/);
  const media = css.indexOf(HOVER_MEDIA);
  assert.ok(media >= 0, 'hover media query missing');
  assert.match(rule('.card-preview', css.slice(media)), /display:\s*block/);
  // Script: the same query gates the opening.
  const app = create({hover: false});
  assert.equal(app.run('CARD_PREVIEW_MEDIA'), '(hover: hover) and (pointer: fine)');
  app.context.list = [series];
  app.run('_searchResults = list');
  app.context.ev = fakeCard(0).event;
  app.run('_onCardPreviewOver(ev)');
  app.flush();
  assert.equal(app.timers.length, 0);
  assert.equal(app.run('_cardPreviewEl'), null, 'no hover: no preview');
  // A touch or pen pointer opens nothing even on a hover-capable screen.
  const touch = create();
  touch.context.list = [series];
  touch.run('_searchResults = list');
  const {event} = fakeCard(0);
  touch.context.ev = {...event, pointerType: 'touch'};
  touch.run('_onCardPreviewOver(ev)');
  touch.flush();
  assert.equal(touch.run('_cardPreviewEl'), null);
});

test('a scroll under a resting mouse keeps the preview shut until it moves', () => {
  const app = create();
  app.context.list = [series];
  app.run('_searchResults = list');
  const {event} = fakeCard(0);
  app.context.ev = event;
  app.run('_onCardPreviewOver(ev)');
  app.run('_holdCardPreview()');        // what a rail scroll or an arrow press does
  app.flush();
  assert.equal(app.run('_cardPreviewEl'), null, 'opened during a scroll');
  // A gliding rail never opens one either.
  app.run('_cardPreviewHold = null');
  const gliding = fakeCard(0);
  gliding.card.closest = (inner => s => (s === '.shelf-rail'
    ? {classList: {contains: c => c === 'is-gliding'}} : inner(s)))(gliding.card.closest);
  app.context.ev = gliding.event;
  app.run('_onCardPreviewOver(ev)');
  app.flush();
  assert.equal(app.run('_cardPreviewEl'), null, 'opened on a gliding rail');
});

test('(e) a coming-soon preview shows the release date, as the card badge does', () => {
  const app = create();
  const upcoming = {...movie, id: 11, coming_soon: true, release_date: '2027-03-14'};
  const unknown = {...series, id: 12, coming_soon: true, release_date: null};
  app.context.list = [upcoming, unknown];
  app.run('_searchResults = list');
  const film = fakeCard(0);
  app.context.ev = film.event;
  app.run('_onCardPreviewOver(ev)');
  app.flush();
  const html = app.run('_cardPreviewEl.innerHTML');
  assert.match(html, /<span class="cp-upcoming upcoming-date">title.upcomingOn 14 marzo 2027<\/span>/);
  // Not out yet: no Riproduci in the zoom either.
  assert.doesNotMatch(html, /cp-btn-play/);
  const other = fakeCard(1);
  app.context.ev = other.event;
  app.run('_onCardPreviewOver(ev)');
  app.flush();
  const html2 = app.run('_cardPreviewEl.innerHTML');
  assert.match(html2, /<span class="cp-upcoming upcoming-date"><span data-i18n="catalog\.upcoming">catalog\.upcoming<\/span><\/span>/, "no date: plain label");
  assert.doesNotMatch(html2, /uscita il/);
  // A series with no season out, even without the coming_soon flag: no Riproduci.
  const noSeasons = {...series, id: 13, coming_soon: false, seasons_count: 0, release_date: null};
  app.context.list = [noSeasons];
  app.run('_searchResults = list');
  const zero = fakeCard(0);
  app.context.ev = zero.event;
  app.run('_onCardPreviewOver(ev)');
  app.flush();
  assert.doesNotMatch(app.run('_cardPreviewEl.innerHTML'), /cp-btn-play/);
});

test('(f) a series with a season not out has no Riproduci on card, rail or zoom (Harry Potter)', () => {
  // As on the "In arrivo" rail: 1 season, upcoming_seasons set, not coming_soon.
  const potter = {...series, id: 21, name: 'Harry Potter', coming_soon: false, seasons_count: 1,
    upcoming_seasons: [{number: 1}], release_date: '2027-01-01', score: '3.2'};
  const aired = {...series, id: 22, coming_soon: false, upcoming_seasons: []};
  const app = create();
  const cards = [];
  app.context.rail = {appendChild: card => cards.push(card)};
  app.context.list = [potter, aired];
  app.run("_searchResults = list; renderResultCards(list, rail, 0)");
  app.run("renderResultCards(list, rail, 0, 'shelf-item', {bare: true, portrait: true})");
  // Grid card: banner present, no Riproduci. Bare rail card: no Riproduci.
  assert.match(cards[0].innerHTML, /upcoming-date/);
  assert.doesNotMatch(cards[0].innerHTML, /search:watch|card-watch/);
  assert.doesNotMatch(cards[2].innerHTML, /search:watch|card-watch/);
  // A series already out keeps its Riproduci.
  assert.match(cards[1].innerHTML, /search:watch/);
  assert.match(cards[3].innerHTML, /search:watch/);
  // Zoom: banner shown, no Riproduci.
  const hp = fakeCard(0);
  app.context.ev = hp.event;
  app.run('_onCardPreviewOver(ev)');
  app.flush();
  const html = app.run('_cardPreviewEl.innerHTML');
  assert.match(html, /cp-upcoming upcoming-date/);
  assert.doesNotMatch(html, /cp-btn-play|search:watch/);
  // The rule is shared: every item with a banner has no watch action.
  for (const item of [potter, {...movie, coming_soon: true}, {...series, coming_soon: true}]) {
    app.context.it = item;
    assert.notEqual(app.run("upcomingBannerHtml(it)"), '');
    assert.equal(app.run("_cardWatchAttrs(it, 'streamingcommunity')"), null);
  }
});

test('(g) a row whose only date was the 1970 placeholder shows the premiere year filled in', () => {
  // I Pinguini di Madagascar: the server drops 1970 and fills year from the
  // title page (search.fill_placeholder_years); card and zoom show 2008.
  const penguins = {...series, id: 31, name: 'I Pinguini di Madagascar', release_date: null,
    last_air_date: null, date_placeholder: true, year: '2008'};
  const app = create();
  const cards = [];
  app.context.rail = {appendChild: card => cards.push(card)};
  app.context.list = [penguins];
  app.run("_searchResults = list; renderResultCards(list, rail, 0)");
  app.run("renderResultCards(list, rail, 0, 'shelf-item', {bare: true})");
  assert.match(cards[0].innerHTML, />2008</);
  assert.match(cards[1].innerHTML, /2008/);
  assert.doesNotMatch(cards[0].innerHTML + cards[1].innerHTML, /1970/);
  const card = fakeCard(0);
  app.context.ev = card.event;
  app.run('_onCardPreviewOver(ev)');
  app.flush();
  assert.match(app.run('_cardPreviewEl.innerHTML'), /2008/);
});

test('(h) "In arrivo": no "+" in the zoom; the rail card carries title and banner', () => {
  const upcomingFilm = {...movie, id: 41, name: 'Film Futuro', coming_soon: true, release_date: '2027-03-14'};
  const upcomingSeries = {...series, id: 42, name: 'Serie Futura', coming_soon: false, seasons_count: 1,
    upcoming_seasons: [{number: 2}], score: '7.4'};
  const aired = {...series, id: 43, name: 'Serie Uscita', coming_soon: false, upcoming_seasons: [], score: '8.1'};
  const app = create();
  const cards = [];
  app.context.rail = {appendChild: card => cards.push(card)};
  app.context.list = [upcomingFilm, upcomingSeries, aired];
  app.run("_searchResults = list; renderResultCards(list, rail, 0, 'shelf-item', {bare: true})");
  // Zoom: the inert "+" is gone for every title with the banner, film or series.
  for (const [idx, plus] of [[0, false], [1, false], [2, true]]) {
    const card = fakeCard(idx);
    app.context.ev = card.event;
    app.run('_onCardPreviewOver(ev)');
    app.flush();
    const html = app.run('_cardPreviewEl.innerHTML');
    assert.equal(/ti-plus/.test(html), plus, `"+" for item ${idx}`);
  }
  // Rail card: title on the artwork, the "In arrivo" banner only where due,
  // and the score as in a grid card; nothing under the card.
  assert.match(cards[0].innerHTML, /poster-title-name">Film Futuro</);
  assert.match(cards[0].innerHTML, /badge poster-title-upcoming upcoming-date">title.upcomingOn 14 marzo 2027</);
  assert.match(cards[1].innerHTML, /poster-title-upcoming upcoming-date/);
  assert.match(cards[1].innerHTML, /★ 7\.4/);
  assert.doesNotMatch(cards[2].innerHTML, /upcoming-date/);
  assert.match(cards[2].innerHTML, /poster-title-name">Serie Uscita</);
  for (const card of cards) assert.doesNotMatch(card.innerHTML, /card-meta/);
  assert.match(css, /\.poster-title \.poster-title-upcoming \{[^}]*margin-top/);
});
