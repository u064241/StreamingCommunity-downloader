// Start page rail cards, closer to the source's own rows:
// (a) the Top 10 shows a vertical 2:3 poster in front of its numeral, nothing
//     under the poster;
// (b) the other rails (trending, genre rows) keep the 16:9 artwork but carry
//     no title or badge under the card: the hover preview shows them;
// (c) "Aggiunti di recente" shows a vertical poster with a red label at the
//     foot of the artwork, white text;
// (d) that label reads at >= 4.5:1 on every theme (Scuro, Blu, Grafite,
//     Contrasto), computed from the real tokens.css and pages.css.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const css = fs.readFileSync('app/static/css/pages.css', 'utf8').replace(/\r\n/g, '\n');
const tokens = fs.readFileSync('app/static/css/tokens.css', 'utf8').replace(/\r\n/g, '\n');

function rule(selector, text = css) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = text.match(new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`));
  return m ? m[1] : '';
}

function fakeElement() {
  const el = {
    dataset: {}, innerHTML: '', style: {}, children: [], className: '',
    scrollWidth: 0, clientWidth: 0, scrollLeft: 0, hidden: false, disabled: false,
    classList: {
      _set: new Set(),
      add(name) { this._set.add(name); },
      toggle(name, force) { if (force) this._set.add(name); else this._set.delete(name); },
      remove(name) { this._set.delete(name); },
      contains(name) { return this._set.has(name) || el.className.split(' ').includes(name); },
    },
    parts: {},
    appendChild(child) { el.children.push(child); return child; },
    addEventListener() {}, insertAdjacentHTML() {},
    querySelectorAll() { return []; },
    querySelector(selector) {
      if (!el.parts[selector]) el.parts[selector] = fakeElement();
      return el.parts[selector];
    },
  };
  return el;
}

function create() {
  const host = fakeElement();
  const extra = fakeElement();
  const more = fakeElement();
  const escapeHtml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const context = vm.createContext({
    URLSearchParams, AbortController,
    location: {hash: ''}, history: {length: 1},
    window: {addEventListener() {}},
    document: {
      getElementById: id => ({'home-shelves': host, 'home-extra-rows': extra,
        'home-sections-more': more}[id] || null),
      querySelector: () => null,
      createElement: () => fakeElement(),
    },
    api: {get: () => Promise.resolve({title: 'Azione', items: items(4)})},
    currentSource: 'streamingcommunity', currentDomain: 'example.test',
    registerActions() {}, t: (key, p) => (p && p.name !== undefined ? `${key}:${p.name}` : key), escapeHtml, itemYear: () => '2024',
    imageUrl: name => `/api/image/${name}`,
    setTimeout: () => 1, clearTimeout() {},
  });
  const run = code => vm.runInContext(code, context);
  for (const file of ['router.js', 'page-search.js']) {
    run(fs.readFileSync(`app/static/${file}`, 'utf8'));
  }
  run('loadRequestStatuses = () => {}; applyClientFilter = () => {}');
  return {run, context, host, extra};
}

const items = n => Array.from({length: n}, (_, i) => ({
  id: i + 1, type: 'tv', name: `Titolo ${i + 1}`, score: '7.5',
  backdrop: `/img/b${i + 1}.jpg`, poster: `/img/p${i + 1}.jpg`,
}));

function renderHome() {
  const app = create();
  app.context.shelves = [
    {key: 'trending', title: 'Di tendenza', items: items(3)},
    {key: 'top10', title: 'Top 10 di oggi', items: items(10)},
    {key: 'latest', title: 'Aggiunti di recente', items: items(3)},
  ];
  app.run("_homeCache[`${currentSource}:${currentDomain}`] = {shelves, stamp: null}; renderShelves()");
  const cards = section => section.parts['.shelf-rail'].children;
  const [trending, top10, latest] = app.host.children.map(cards);
  return {app, trending, top10, latest};
}

const NO_TEXT_UNDER = card => {
  assert.doesNotMatch(card.innerHTML, /class="card-meta"/);
  assert.doesNotMatch(card.innerHTML, /card-title-text/);
  assert.doesNotMatch(card.innerHTML, /card-badges|class="badge /);
};

test('(a) the Top 10 shows a 2:3 poster in front of its numeral, nothing under it', () => {
  const {top10} = renderHome();
  assert.equal(top10.length, 10);
  top10.forEach((card, i) => {
    assert.match(card.className, /\bshelf-item-portrait\b/);
    assert.match(card.innerHTML, /class="poster-wrap is-portrait has-backdrop"/);
    // The vertical poster, not the backdrop, fills the frame.
    assert.match(card.innerHTML, new RegExp(`class="poster-main" src="/img/p${i + 1}\\.jpg"`));
    assert.doesNotMatch(card.innerHTML, /poster-label/);
    NO_TEXT_UNDER(card);
  });
  // The frame is 2:3, and the numeral is as tall as that frame.
  assert.match(rule('.shelf-item .poster-wrap.is-portrait'), /aspect-ratio:\s*2\s*\/\s*3/);
  assert.match(rule('.shelf-item.shelf-item-ranked'),
    /--rank-art-h:\s*calc\(var\(--shelf-poster-w\) \* 3 \/ 2\)/);
  assert.match(rule('.shelf-item.shelf-item-portrait'), /width:\s*var\(--shelf-poster-w\)/);
});

test('(b) trending and genre rows keep 16:9 artwork with no text under the card', async () => {
  const {app, trending} = renderHome();
  trending.forEach((card, i) => {
    assert.equal(card.className, 'shelf-item');
    assert.match(card.innerHTML, /class="poster-wrap has-backdrop"/);
    assert.match(card.innerHTML, new RegExp(`class="poster-main" src="/img/b${i + 1}\\.jpg"`));
    assert.doesNotMatch(card.innerHTML, /poster-label|is-portrait/);
    NO_TEXT_UNDER(card);
    // The title is on the artwork (no text under the card), and stays the accessible name.
    assert.match(card.innerHTML, new RegExp(`<div class="poster-title" title="Titolo ${i + 1}"><span class="poster-title-name">Titolo ${i + 1}</span><span class="poster-title-meta">`));
    assert.match(card.innerHTML, new RegExp(`aria-label="ui\\.search\\.openItem:Titolo ${i + 1}"`));
  });
  // A genre row loaded further down the page.
  app.run(`_catalogGeneration = 1; _homeSectionState = {generation: 1, loading: false, offset: 0,
    sections: [{section: 'genre', genre_id: 4, title: 'Azione'}]}`);
  await app.run('loadHomeSections()');
  const genre = app.extra.children[0].parts['.shelf-rail'].children;
  assert.equal(genre.length, 4);
  genre.forEach(card => {
    assert.match(card.innerHTML, /class="poster-wrap has-backdrop"/);
    assert.doesNotMatch(card.innerHTML, /poster-label|is-portrait/);
    NO_TEXT_UNDER(card);
  });
  // The preview still carries title, score and year for these cards.
  app.run('_searchResults = ' + JSON.stringify(items(1).map(i => ({...i, release_date: '2024-01-01'}))));
  const fakeCard = {dataset: {idx: '0'}, closest: () => null, getAttribute: () => null,
    querySelector: () => null};
  app.context.fakeCard = fakeCard;
  const preview = app.run('_cardPreviewMarkup(fakeCard)');
  assert.match(preview, /class="cp-title"/, "the panel repeats the title");
  assert.match(preview, /class="cp-score">title\.ratingValue</);
  assert.match(preview, /2024/);
});

test('(c) "Aggiunti di recente" shows a landscape card with a red label', () => {
  const {latest} = renderHome();
  assert.equal(latest.length, 3);
  latest.forEach(card => {
    assert.doesNotMatch(card.className, /shelf-item-portrait/);
    assert.doesNotMatch(card.className, /shelf-item-ranked/);
    assert.doesNotMatch(card.innerHTML, /is-portrait/);
    assert.match(card.innerHTML, /has-label/);
    const label = card.innerHTML.match(/<div class="poster-label">(.*?)<\/div>/);
    assert.ok(label, 'label missing');
    assert.match(label[1], /data-i18n="catalog\.recentlyAdded"/);
    NO_TEXT_UNDER(card);
  });
  const body = rule('.poster-label');
  assert.match(body, /background:\s*var\(--label-new\)/);
  assert.match(body, /(?:^|\n|;)\s*color:\s*(?:#fff\b|var\(--hex-fff\))/);
  assert.match(body, /bottom:\s*0/);
  // Only that shelf: a latest shelf from another source gets no label.
  const app = create();
  app.context.shelves = [{key: 'latest', title: 'x', source: 'animeunity', items: items(2)}];
  app.run("_homeCache[`${currentSource}:${currentDomain}`] = {shelves, stamp: null}; renderShelves()");
  app.host.children[0].parts['.shelf-rail'].children.forEach(card =>
    assert.doesNotMatch(card.innerHTML, /poster-label|is-portrait/));
  // The label's text exists in both languages.
  const i18n = fs.readFileSync('app/static/i18n.js', 'utf8');
  assert.match(i18n, /"catalog\.recentlyAdded": \{it: "Aggiunto di recente", en: "[^"]+"\}/);
});

// WCAG relative luminance and contrast.
function luminance(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test('(d) the label reads at >= 4.5:1 on all four themes', () => {
  const base = tokens.match(/--label-new:\s*(#[0-9a-fA-F]{3,6})\s*;/);
  assert.ok(base, '--label-new missing from tokens.css');
  const text = rule('.poster-label').match(/(?:^|\n|;)\s*color:\s*(#[0-9a-fA-F]{3,6}|var\(--hex-[0-9a-fA-F]{3,6}\))/)[1].replace(/var\(--hex-([0-9a-fA-F]+)\)/, '#$1');
  for (const theme of ['dark', 'blue', 'graphite', 'contrast']) {
    const block = css.match(new RegExp(`html\\[data-theme="${theme}"\\]\\s*\\{([^}]*)\\}`));
    if (theme !== 'dark') assert.ok(block, `theme ${theme} not found`);
    const override = block && block[1].match(/--label-new:\s*(#[0-9a-fA-F]{3,6})/);
    const bg = override ? override[1] : base[1];
    const ratio = contrast(text, bg);
    assert.ok(ratio >= 4.5, `${theme}: ${ratio.toFixed(2)}:1`);
  }
});
