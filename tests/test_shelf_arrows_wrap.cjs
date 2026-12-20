// The rail arrows make the rail a loop: ">" keeps moving right and, past the
// last title, the first titles follow; "<" keeps moving left the same way.
// Each click moves six cards (SHELF_STEP in page-search.js), or fewer when
// fewer fit whole on screen: a longer step would carry cards past unseen.
// The episode rail (data-shelf-step="fit") steps by every card that fits.
// Runs the real _wireShelfArrows from page-search.js against a fake rail that
// models scrollLeft, card positions, DOM reordering and animation frames.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const source = fs.readFileSync('app/static/page-search.js', 'utf8').replace(/\r\n/g, '\n');
const start = source.indexOf('function _wireShelfArrows(section)');
assert.ok(start >= 0, '_wireShelfArrows not found');
const end = source.indexOf('\n}\n', start) + 3;
const wire = source.slice(start, end);

const CARD = 144;          // 132 px card + 12 px gap
const VIEW = 1000;         // clientWidth: seven cards fit, so a step is six
const STEP = 6;            // cards per arrow click
// 31 titles: 31 is prime and not a multiple of 6, so six-card steps reach every
// title before they repeat, and a loop test sees each one.
const N = 31;

// opts models an episode rail: wider cards and a padding box (pages.css).
function makeRail(n, opts = {}) {
  // hidden: ids of cards the kind filter hides (applyClientFilter, class
  // d-none). Such a card takes no room and its box is all zeros, as in the DOM.
  // snap: models CSS scroll snapping (pages.css: scroll-snap-type, switched off
  // by .is-gliding). Once the class is gone, the next layout read or rendered
  // frame moves the rail to the nearest snap position: a card's start less
  // snapPad (scroll-padding-inline). round: scrollLeft holds whole pixels, as
  // at a device pixel ratio of 1.
  const {width = 132, gap = 12, pad = 0, view = VIEW, hidden = new Set(),
    snap = false, snapPad = pad, round = false} = opts;
  const pitch = width + gap;
  const children = Array.from({length: n}, (_, id) => ({
    id, offsetWidth: hidden.has(id) ? 0 : width,
    classList: {contains: c => c === 'd-none' && hidden.has(id)},
  }));
  const shown = () => children.filter(c => !hidden.has(c.id));
  const classes = new Set();
  let unsnapped = false;
  const clamp = v => Math.max(0, Math.min(rail.scrollWidth - view, round ? Math.round(v) : v));
  function settle() {
    if (!snap || !unsnapped || classes.has('is-gliding')) return;
    unsnapped = false;
    const points = shown().map((_, i) => clamp(pad + i * pitch - snapPad));
    rail._left = points.reduce((best, p) => (Math.abs(p - rail._left) < Math.abs(best - rail._left) ? p : best), points[0]);
  }
  const rail = {
    children, clientWidth: view, clientLeft: 0, _left: 0, pad, settle,
    classList: {
      add: c => { classes.add(c); if (c === 'is-gliding') unsnapped = false; },
      remove: c => { if (classes.delete(c) && c === 'is-gliding') unsnapped = true; },
      contains: c => classes.has(c),
    },
    // A flex gap sits between cards only, never after the last one.
    get scrollWidth() { return 2 * pad + Math.max(0, shown().length * pitch - gap); },
    get scrollLeft() { settle(); return this._left; },
    set scrollLeft(v) {
      settle();
      this._left = clamp(v);
      if (!classes.has('is-gliding')) unsnapped = true;
    },
    getBoundingClientRect() { return {left: 0, right: view}; },
    get firstChild() { return children[0]; },
    // A node not yet in the rail (a copy) is inserted, one already there moves.
    appendChild(node) { detach(node); children.push(node); return node; },
    insertBefore(node, ref) {
      detach(node);
      const at = ref ? children.indexOf(ref) : children.length;
      children.splice(at, 0, node);
      return node;
    },
    removeChild(node) { detach(node); return node; },
    addEventListener() {},
  };
  function detach(node) {
    const at = children.indexOf(node);
    if (at >= 0) children.splice(at, 1);
  }
  // Screen position of a card: its slot in the rail minus how far the rail is scrolled.
  // A copy (cloneNode) has its own id, `copy of <id>`, and the same width.
  function dress(card) {
    Object.defineProperty(card, 'getBoundingClientRect', {value() {
      if (hidden.has(card.id)) return {left: 0, right: 0};
      const left = pad + shown().indexOf(card) * pitch - rail.scrollLeft;
      return {left, right: left + width};
    }});
    Object.defineProperty(card, 'cloneNode', {value() {
      return dress({id: `copy of ${card.id}`, offsetWidth: card.offsetWidth, classList: {contains: () => false}});
    }});
    return card;
  }
  children.forEach(dress);
  return rail;
}

function setup(n, wirings = 1, opts = {}) {
  const rail = makeRail(n, opts);
  // Every live handler runs on a click, like the DOM; a handler whose signal
  // was aborted by a later wiring is gone.
  const makeArrow = () => ({
    hidden: false, handlers: {}, listeners: {},
    addEventListener(type, fn, opts = {}) {
      const list = (this.handlers[type] ||= []);
      list.push({fn, signal: opts.signal});
      this.listeners[type] = () => list.filter(h => !h.signal?.aborted).forEach(h => h.fn());
    },
  });
  const prev = makeArrow(), next = makeArrow();
  // The episode rail asks for a step of one screenful (data-shelf-step="fit").
  const section = {dataset: opts.fit ? {shelfStep: 'fit'} : {}, querySelector:sel => ({'.shelf-rail': rail, '.shelf-arrow-prev': prev, '.shelf-arrow-next': next})[sel]};

  // Manual clock and frame queue: flush() runs every pending animation frame
  // at a time well past the glide, so each glide finishes in one call.
  let clock = 0;
  let frames = [];
  const context = vm.createContext({
    getComputedStyle: () => ({paddingLeft: `${rail.pad}px`, paddingRight: `${rail.pad}px`}),
    AbortController,
    performance: {now: () => clock},
    requestAnimationFrame: fn => { frames.push(fn); return frames.length; },
    cancelAnimationFrame: id => { if (frames[id - 1]) frames[id - 1] = null; },
  });
  vm.runInContext(wire + '\nthis.wire = _wireShelfArrows;', context);
  for (let i = 0; i < wirings; i++) context.wire(section);
  const flush = () => {
    let guard = 0;
    while (frames.some(Boolean) && guard++ < 100) {
      clock += 1000;
      const pending = frames;
      frames = [];
      pending.forEach(fn => fn && fn(clock));
    }
    rail.settle();                                 // the frame is rendered
  };
  // One animation frame `ms` into the glide, which then is still running.
  const frame = ms => {
    clock += ms;
    const pending = frames;
    frames = [];
    pending.forEach(fn => fn && fn(clock));
  };
  return {rail, prev, next, flush, frame};
}

// Id of the first card that is at least half on screen.
function firstVisible(rail) {
  const card = rail.children.find(c => c.getBoundingClientRect().left >= -CARD / 2);
  return card.id;
}

function clicks(arrow, rail, flush, times) {
  const seen = [];
  for (let i = 0; i < times; i++) {
    arrow.listeners.click();
    flush();
    seen.push(firstVisible(rail));
  }
  return seen;
}

test('">" keeps moving right: past the last title the first ones follow', () => {
  const {rail, next, flush} = setup(N);
  const seen = clicks(next, rail, flush, 2 * N);
  let prev = 0;
  for (const id of seen) {
    const forward = (id - prev + N) % N;
    assert.ok(forward >= 1 && forward <= STEP, `step from ${prev} to ${id} is not a short forward move`);
    prev = id;
  }
  assert.equal(new Set(seen).size, N, 'the loop must reach every title');
});

test('"<" keeps moving left: before the first title the last ones come', () => {
  const {rail, prev: back, flush} = setup(N);
  const seen = clicks(back, rail, flush, 2 * N);
  let current = 0;
  for (const id of seen) {
    const backward = (current - id + N) % N;
    assert.ok(backward >= 1 && backward <= STEP, `step from ${current} to ${id} is not a short backward move`);
    current = id;
  }
  assert.equal(new Set(seen).size, N, 'the loop must reach every title');
});

test('a click at the end never shows a jump back to the start', () => {
  const {rail, next, flush} = setup(N);
  rail.scrollLeft = rail.scrollWidth - VIEW;       // already at the end
  const before = firstVisible(rail);
  next.listeners.click();
  flush();
  const after = firstVisible(rail);
  const forward = (after - before + N) % N;
  assert.ok(forward >= 1 && forward <= STEP, `from ${before} to ${after}: not a short forward step`);
});

test('a click during a glide continues from where the rail is heading', () => {
  const {rail, next, flush} = setup(N);
  next.listeners.click();
  next.listeners.click();                          // before the first glide finished
  flush();
  assert.equal(rail.scrollLeft, 2 * STEP * CARD, 'two clicks should add up to two steps');
});

test('the rail is in glide mode only while it moves', () => {
  const {rail, next, flush} = setup(N);
  next.listeners.click();
  assert.equal(rail.classList.contains('is-gliding'), true);
  flush();
  assert.equal(rail.classList.contains('is-gliding'), false);
});

test('both arrows stay visible when the rail overflows', () => {
  const {prev, next} = setup(N);
  assert.equal(prev.hidden, false);
  assert.equal(next.hidden, false);
});

test('a rail that fits shows no arrows', () => {
  const {prev, next} = setup(2);
  assert.equal(prev.hidden, true);
  assert.equal(next.hidden, true);
});

// The title page's "Correlati" rail can hold as few as 7 or 8 titles, so it can
// scroll less than one six-card step. Rotating a full step there needed a scroll
// correction larger than the scroll position: the browser clamped it at 0 and
// the cards on screen jumped back on every click (154 px at 1400 px wide).
test('a short rail never makes the cards on screen jump when it wraps', () => {
  const {rail, next, prev: back, flush} = setup(9);   // 9 * 144 - 1000 = 296 px of scroll
  assert.ok(rail.scrollWidth - VIEW < STEP * CARD, 'the rail must be shorter than a full step');
  const onScreen = x => x > -CARD && x < VIEW;
  for (const arrow of [next, back]) {
    const seen = new Set();
    for (let i = 0; i < 12; i++) {
      const before = new Map(rail.children.map(c => [c.id, c.getBoundingClientRect().left]));
      arrow.listeners.click();
      // The click itself (rotation included) must not move anything on screen:
      // only the glide that follows does.
      for (const card of rail.children) {
        const was = before.get(card.id), now = card.getBoundingClientRect().left;
        if (onScreen(was) && onScreen(now)) assert.equal(now, was, `card ${card.id} jumped on click ${i}`);
      }
      flush();
      rail.children.forEach(c => { if (onScreen(c.getBoundingClientRect().left)) seen.add(c.id); });
    }
    assert.equal(seen.size, 9, 'the loop must bring every title on screen');
  }
});

test('wiring the same rail again does not double the step of a click', () => {
  const once = setup(N, 1);
  const twice = setup(N, 2);
  once.next.listeners.click(); once.flush();
  twice.next.listeners.click(); twice.flush();
  assert.equal(twice.rail._left, once.rail._left);
  assert.equal(firstVisible(twice.rail), firstVisible(once.rail));
});

// Episode rails (title page): 304 px cards, 12 px gap, 84 px padding each side.
// At 1300 px three fit whole. A six-card step there carried the cards between
// two screenfuls past without stopping, so some episodes could never be seen
// or downloaded; and the step changed with the season length (3 with 7
// episodes, 4 with 8, 6 with 10 or more).
const EPISODE = {width: 304, gap: 12, pad: 84, view: 1300};

function wholeOnScreen(rail) {
  return rail.children.filter(c => {
    const r = c.getBoundingClientRect();
    return r.left >= rail.pad - 1 && r.right <= rail.clientWidth - rail.pad + 1;
  }).map(c => c.id);
}

for (const n of [7, 8, 10, 12, 13, 20, 31]) {
  test(`episode rail of ${n}: every episode stops on screen, same step each click`, () => {
    for (const dir of [1, -1]) {
      const {rail, next, prev: back, flush} = setup(n, 1, EPISODE);
      const arrow = dir > 0 ? next : back;
      const seen = new Set(wholeOnScreen(rail));
      let first = wholeOnScreen(rail)[0];
      const steps = new Set();
      for (let i = 0; i < 2 * n; i++) {
        arrow.listeners.click();
        flush();
        const whole = wholeOnScreen(rail);
        whole.forEach(id => seen.add(id));
        // The rail comes to rest with a card exactly at the padding edge.
        const lead = rail.children.find(c => c.id === whole[0]).getBoundingClientRect().left;
        assert.equal(lead, rail.pad, `click ${i}: the first card is not aligned`);
        steps.add(((dir > 0 ? whole[0] - first : first - whole[0]) + n) % n);
        first = whole[0];
      }
      assert.deepEqual([...steps], [3], `steps ${[...steps]}: three fit, so each click moves three`);
      assert.equal(seen.size, n, 'every episode must stop whole on screen');
    }
  });
}

test('a wide window still moves six cards, never more', () => {
  const {rail, next, flush} = setup(N, 1, {view: 1600});
  next.listeners.click();
  flush();
  assert.equal(rail.scrollLeft, STEP * CARD);
});

// Episode rails as on the source: each card is 1/k of the rail's inner width
// (pages.css, --ep-per-view), so k cards fill a screen exactly and the widths
// are fractional. The step is one screenful (k cards), not capped at six.
function episodeRail(perView, inner = 1100, gap = 12) {
  return {width: (inner - (perView - 1) * gap) / perView, gap, pad: 0, view: inner, fit: true};
}

function walk(n, opts, dir, clickCount = 2 * n) {
  const {rail, next, prev: back, flush} = setup(n, 1, opts);
  const arrow = dir > 0 ? next : back;
  const seen = new Set(wholeOnScreen(rail));
  let first = wholeOnScreen(rail)[0];
  const steps = [];
  for (let i = 0; i < clickCount; i++) {
    arrow.listeners.click();
    flush();
    const whole = wholeOnScreen(rail);
    whole.forEach(id => seen.add(id));
    const lead = rail.children.find(c => c.id === whole[0]).getBoundingClientRect().left;
    assert.ok(Math.abs(lead - rail.pad) < 0.5, `click ${i}: the first card is cut (left ${lead})`);
    steps.push(((dir > 0 ? whole[0] - first : first - whole[0]) + n) % n);
    first = whole[0];
  }
  return {seen, steps, rail};
}

for (const n of [7, 8, 10, 12, 13, 20, 31]) {
  test(`episode rail, six per view, season of ${n}: one screenful per click, nothing cut, full loop`, () => {
    const opts = episodeRail(6);
    // One screenful per click whatever the season length: a rail shorter than
    // two screenfuls glides over copies of the cards that come round the loop.
    const expected = 6;
    for (const dir of [1, -1]) {
      const {seen, steps, rail} = walk(n, opts, dir);
      assert.equal(wholeOnScreen(rail).length, 6, 'six cards must be whole on screen');
      assert.deepEqual([...new Set(steps)], [expected], `steps ${[...new Set(steps)]} with ${n} episodes`);
      assert.equal(seen.size, n, 'every episode must stop whole on screen');
    }
  });
}

for (const [perView, inner] of [[4, 760], [3, 560], [2, 300], [7, 1500]]) {
  test(`episode rail, ${perView} per view: the step follows what fits, not a fixed six`, () => {
    const {seen, steps} = walk(31, episodeRail(perView, inner), 1, 40);
    assert.deepEqual([...new Set(steps)], [perView]);
    assert.equal(seen.size, 31);
  });
}

// Regression: with cards of exactly 1/6 of the rail, fractional widths made
// fitCount() floor 5.9999 to 5 at some scroll positions, so the step
// alternated between 6 and 5 (3 and 2 at three per view) and the rail no
// longer stopped on screenful boundaries; seven per view was capped at six.
// The title page's "Correlati" rail is marked data-shelf-step="fit": each click
// moves every card that fits whole, so no card is cut at the edge.
test('the related rail moves whole cards only, in fit mode', () => {
  const {rail, next, flush} = setup(8, 1, {fit: true, view: 500});
  // Three cards fit in 500 px (3 * 144 = 432): one click moves exactly three.
  next.listeners.click();
  flush();
  assert.equal(rail.scrollLeft, 3 * 144, 'one click should move exactly the three cards that fit');
  for (let i = 1; i < 12; i++) {
    next.listeners.click();
    flush();
    const aligned = rail.children.some(c => Math.abs(c.getBoundingClientRect().left) < 1);
    assert.ok(aligned, `click ${i}: no card is aligned to the left edge`);
  }
});

test('fractional card widths still count six whole cards and step six', () => {
  for (const inner of [1000, 1100, 1234, 1337, 1600]) {
    for (const n of [12, 13, 20]) {
      const {steps} = walk(n, episodeRail(6, inner), 1, n);
      assert.deepEqual([...new Set(steps)], [6], `inner ${inner}, ${n} episodes: steps ${[...new Set(steps)]}`);
    }
  }
});

// ── "Correlati" (title page) as laid out by pages.css ─────────────────────────
// The rail clips at its padding box, not its content box: a side padding shows
// a slice of the neighbouring cards, and fixed-width cards leave a slice of the
// last one at the far edge. The geometry is read from pages.css, so this checks
// the real layout rather than a copy of it.
const css = fs.readFileSync('app/static/css/pages.css', 'utf8').replace(/\r\n/g, '\n');
function cssRule(selector) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.match(new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`));
  return m ? m[1] : '';
}
function sidePadding(body) {
  const inline = body.match(/padding-inline:\s*([\d.]+)(?:px)?\s*;/);
  if (inline) return Number(inline[1]);
  const short = body.match(/(?:^|[\s;])padding:\s*([^;]+);/);
  if (!short) return null;
  const parts = short[1].trim().split(/\s+/).map(v => parseFloat(v) || 0);
  return parts.length === 1 ? parts[0] : parts[1];
}
function relatedGeometry(inner) {
  const pad = sidePadding(cssRule('.th-related .shelf-rail')) ?? sidePadding(cssRule('.shelf-rail'));
  const perView = /per-view/.test(cssRule('.th-related .shelf-item'));
  const gap = 12;
  if (!perView) return {width: 190, gap, pad, view: inner + 2 * pad, fit: true};
  // Same breakpoints as the episode rail (container widths of the rail).
  const k = inner >= 1100 ? 6 : inner >= 900 ? 5 : inner >= 680 ? 4 : inner >= 460 ? 3 : 2;
  return {width: (inner - (k - 1) * gap) / k, gap, pad, view: inner + 2 * pad, fit: true, k};
}

// Every card that shows any part inside the rail's clip box is whole.
function cutCards(rail) {
  return rail.children.filter(c => {
    const r = c.getBoundingClientRect();
    const visible = r.right > 0.5 && r.left < rail.clientWidth - 0.5;
    const whole = r.left >= -0.5 && r.right <= rail.clientWidth + 0.5;
    return visible && !whole;
  }).map(c => c.id);
}

test('pages.css: the related rail has no side padding and sizes its cards per view', () => {
  assert.equal(sidePadding(cssRule('.th-related .shelf-rail')), 0,
    'a side padding shows slices of the neighbouring cards');
  assert.match(cssRule('.th-related .shelf-item'), /per-view/,
    'fixed-width cards leave a slice of the last one at the edge');
});

// The rail holds the titles themselves, once each (no copy to fill the loop):
// a screen never shows a title twice, no card is cut, the loop reaches every
// title, and each click moves what fits, a short rail as much as a long one.
// page-title.js keeps up to 12 titles (twice the widest screenful of six): 12
// is the real rail at its fullest, where every width steps one whole screenful;
// 7 and 8 stay as the shorter rails a title page with few neighbours gets.
// 380 px is the two-per-view breakpoint.
for (const inner of [1276, 1100, 950, 760, 560, 380]) {
  for (const titles of [7, 8, 12]) {
    test(`related rail ${inner}px, ${titles} titles: one card per title, no card cut, full loop`, () => {
      const geo = relatedGeometry(inner);
      const n = titles;
      for (const dir of [1, -1]) {
        const {rail, next, prev: back, flush} = setup(n, 1, geo);
        const arrow = dir > 0 ? next : back;
        assert.deepEqual(cutCards(rail), [], 'cut card before any click');
        const fit = wholeOnScreen(rail).length;
        const expected = fit;   // one screenful, even past a short rail
        const seen = new Set();
        let first = wholeOnScreen(rail)[0];
        for (let i = 0; i < 2 * titles; i++) {
          arrow.listeners.click();
          flush();
          assert.deepEqual(cutCards(rail), [], `click ${i}: a card is cut at the edge`);
          const whole = wholeOnScreen(rail);
          assert.equal(new Set(whole).size, whole.length, `click ${i}: a title is twice on screen`);
          assert.equal(whole.length, fit, `click ${i}: ${whole.length} whole cards, ${fit} fit`);
          whole.forEach(id => seen.add(id));
          const step = ((dir > 0 ? whole[0] - first : first - whole[0]) + n) % n;
          assert.equal(step, expected, `click ${i}: moved ${step}, expected ${expected}`);
          first = whole[0];
        }
        assert.equal(seen.size, titles, 'every related title must stop on screen');
      }
    });
  }
}

// The full related rail (12 titles) steps one whole screenful at every width:
// 6, 5, 4, 3, 2 cards per click, as many as fit.
for (const inner of [1276, 1100, 950, 760, 560, 380]) {
  test(`related rail of 12 titles at ${inner}px: each click moves one whole screenful`, () => {
    const geo = relatedGeometry(inner);
    const {seen, steps, rail} = walk(12, geo, 1, 12);
    assert.equal(wholeOnScreen(rail).length, geo.k);
    assert.deepEqual([...new Set(steps)], [geo.k], `steps ${[...new Set(steps)]} with ${geo.k} per view`);
    assert.equal(seen.size, 12);
  });
}

for (const titles of [5, 6]) {
  test(`related rail of ${titles} titles at six per view shows no arrows`, () => {
    const geo = relatedGeometry(1276);
    assert.equal(geo.k, 6);
    const {prev, next} = setup(titles, 1, geo);
    assert.equal(prev.hidden, true);
    assert.equal(next.hidden, true);
  });
}

// The kind filter of the start page ("Film", "Serie TV") hides cards with
// d-none and leaves them in the rail. The step was measured on the DOM children,
// hidden ones included: a hidden card's box is all zeros, so the distance came
// out negative or wrong and a click did nothing, or skipped titles unseen.
for (const dir of [1, -1]) {
  test(`a filtered rail (${dir > 0 ? '">"' : '"<"'}): every shown title is reached, a short step at a time`, () => {
    // 31 cards, two in three hidden: 11 shown, still more than a screen.
    const hidden = new Set(Array.from({length: N}, (_, i) => i).filter(i => i % 3 !== 0));
    const {rail, next, prev: back, flush} = setup(N, 1, {hidden});
    const arrow = dir > 0 ? next : back;
    const shownIds = () => rail.children.filter(c => !hidden.has(c.id)).map(c => c.id);
    const firstShown = () => rail.children.find(c => !hidden.has(c.id)
      && c.getBoundingClientRect().left >= -CARD / 2).id;
    const total = shownIds().length;
    const seen = new Set();
    let current = firstShown();
    for (let i = 0; i < 2 * total; i++) {
      arrow.listeners.click();
      flush();
      const now = firstShown();
      const order = shownIds();
      const moved = ((order.indexOf(now) - order.indexOf(current)) * dir + total) % total;
      // Positions in the loop are read from the order after the click, so a
      // rotation does not count as a move.
      assert.ok(moved >= 1 && moved <= STEP, `click ${i}: moved ${moved} shown titles`);
      rail.children.forEach(c => {
        const left = c.getBoundingClientRect().left;
        if (!hidden.has(c.id) && left > -CARD && left < VIEW) seen.add(c.id);
      });
      current = now;
    }
    assert.equal(seen.size, total, 'every shown title must come on screen');
  });
}

// ── Where a click comes to rest, on the real rail geometry ────────────────────
// The rails above stop on the arithmetic of their own model. In the browser the
// rail clips at its padding box, snaps to its cards when .is-gliding goes, and
// holds whole pixels. The side padding and the snap inset are read from
// pages.css; the card widths are the ones pages.css gives a shelf item (184 px,
// 240 px from 992 px wide, a Top 10 item adds its rank gutter of 62 or 72 px).
function cssLength(body, prop) {
  const m = body.match(new RegExp(`(?:^|[\\s;])${prop}:\\s*([\\d.]+)(?:px)?\\s*;`));
  return m ? Number(m[1]) : null;
}
function railCss(selector) {
  const own = cssRule(selector);
  const base = cssRule('.shelf-rail');
  return {
    pad: sidePadding(own) ?? sidePadding(base),
    snapPad: cssLength(own, 'scroll-padding-inline') ?? cssLength(base, 'scroll-padding-inline') ?? 0,
  };
}

// A card is cut when part of it shows inside the clip box and part does not.
function cutAtEitherEdge(rail) {
  return rail.children.filter(c => {
    const r = c.getBoundingClientRect();
    const visible = r.right > 0.5 && r.left < rail.clientWidth - 0.5;
    return visible && (r.left < -0.5 || r.right > rail.clientWidth + 0.5);
  }).map(c => c.id);
}
// A card cut on the leading (left) edge of the rail: what a click must not leave.
function cutAtLeft(rail) {
  return rail.children.filter(c => {
    const r = c.getBoundingClientRect();
    return r.right > 0.5 && r.left < -0.5;
  }).map(c => c.id);
}
// Left edge of the first card whose start is inside the clip box.
function leadLeft(rail) {
  return Math.min(...rail.children.map(c => c.getBoundingClientRect().left).filter(x => x >= -0.5));
}

test('pages.css: the shelf rail snaps where the arrows stop, with no side inset', () => {
  for (const selector of ['.shelf-rail', '.th-related .shelf-rail', '.th-episode-rail']) {
    const {pad, snapPad} = railCss(selector);
    // The clip box is the padding box: an inset shows a slice of the card
    // before the leading one after every click.
    assert.equal(pad, 0, `${selector}: a side padding of ${pad}px leaves a slice of a card at the edge`);
    assert.equal(snapPad, pad, `${selector}: the snap inset must match where the arrows stop`);
  }
});

const HOME_RAILS = [
  ['home, 240 px cards', {width: 240, view: 1316}, 30],
  ['home, 184 px cards', {width: 184, view: 830}, 30],
  ['search row, 240 px cards', {width: 240, view: 1600}, 30],
  ['Top 10, 312 px items', {width: 312, view: 1316}, 10],
  ['Top 10, 246 px items', {width: 246, view: 900}, 10],
];
for (const [name, geo, n] of HOME_RAILS) {
  test(`${name}: every click rests with whole cards aligned to the rail edge`, () => {
    for (const dir of [1, -1]) {
      const opts = {...geo, ...railCss('.shelf-rail'), snap: true, round: true};
      const {rail, next, prev: back, flush} = setup(n, 1, opts);
      const arrow = dir > 0 ? next : back;
      for (let i = 0; i < 2 * n; i++) {
        arrow.listeners.click();
        flush();
        assert.deepEqual(cutAtLeft(rail), [], `click ${i}: a card is cut at the left edge`);
        assert.ok(Math.abs(leadLeft(rail) - opts.pad) < 0.5, `click ${i}: the first card starts at ${leadLeft(rail)}`);
      }
    }
  });
}

// Correlati and episodes size their cards as a fraction of the rail, so a step
// is fractional while scrollLeft holds whole pixels. Adding the step to the
// rounded position each click let the error grow until a card showed cut.
for (const [selector, inner] of [['.th-related .shelf-rail', 1276.4], ['.th-related .shelf-rail', 777.7],
  ['.th-episode-rail', 1033.3], ['.th-episode-rail', 561.6]]) {
  for (const snap of [false, true]) {
    test(`${selector} at ${inner}px (snap ${snap ? 'on' : 'off'}): no drift, never a cut card`, () => {
      const k = inner >= 1100 ? 6 : inner >= 900 ? 5 : inner >= 680 ? 4 : inner >= 460 ? 3 : 2;
      const {pad, snapPad} = railCss(selector);
      const opts = {width: (inner - (k - 1) * 12) / k, gap: 12, pad, snapPad, view: inner + 2 * pad,
        fit: true, snap, round: true};
      for (const dir of [1, -1]) {
        const {rail, next, prev: back, flush} = setup(20, 1, opts);
        const arrow = dir > 0 ? next : back;
        for (let i = 0; i < 40; i++) {
          arrow.listeners.click();
          flush();
          assert.deepEqual(cutAtEitherEdge(rail), [], `click ${i}: a card is cut`);
          assert.equal(wholeOnScreen(rail).length, k, `click ${i}: ${k} cards must be whole on screen`);
        }
      }
    });
  }
}

// The rail can be left anywhere by a wheel or a touchpad (proximity snapping
// lets a position far from a card stand). The next click still comes to rest
// on a card, not at the same distance off it.
test('a click from a position left by the wheel rests on a card', () => {
  for (const dir of [1, -1]) {
    const opts = {width: 240, view: 1316, ...railCss('.shelf-rail'), round: true};
    const {rail, next, prev: back, flush} = setup(30, 1, opts);
    rail.scrollLeft = 1000;                        // 1000 = 3 * 252 + 244: off any card
    (dir > 0 ? next : back).listeners.click();
    flush();
    assert.deepEqual(cutAtLeft(rail), [], 'a card is cut at the left edge');
    assert.ok(Math.abs(leadLeft(rail) - opts.pad) < 0.5, `the first card starts at ${leadLeft(rail)}`);
  }
});

// A second click during a glide must not let the browser snap the rail: the
// snap switched back on for a moment between the two glides, and reading the
// position there made the cards jump to the nearest snap point mid-way.
test('a click during a glide does not let the rail snap mid-way', () => {
  const opts = {width: 240, view: 1316, ...railCss('.shelf-rail'), snap: true};
  const {rail, next, flush, frame} = setup(30, 1, opts);
  next.listeners.click();
  frame(0);
  frame(170);                                      // a third of the glide
  const before = new Map(rail.children.map(c => [c.id, c.getBoundingClientRect().left]));
  next.listeners.click();
  for (const card of rail.children) {
    assert.equal(card.getBoundingClientRect().left, before.get(card.id), `card ${card.id} jumped`);
  }
  flush();
  assert.deepEqual(cutAtLeft(rail), [], 'a card is cut at the left edge');
});

// ── The same step on every start page rail ────────────────────────────────────
// The step used to shrink to what a rail could scroll: a Top 10 row, a row the
// kind filter thinned out or any short row moved one card a click, a long row
// five or six. Now each click moves one screenful of whole cards on every rail,
// whatever its card type (16:9, 2:3 portrait, Top 10 with its rank gutter, the
// narrow layout) and however many titles it holds or the filter leaves.
const RAIL_TYPES = [
  ['16:9, 240 px', {width: 240, view: 1316}],
  ['portrait, 160 px', {width: 160, view: 1316}],
  ['Top 10, 160 + 108 px', {width: 268, view: 1316}],
  ['narrow, 184 px', {width: 184, view: 830}],
];
for (const [name, geo] of RAIL_TYPES) {
  test(`${name}: every rail length and filter steps the same screenful`, () => {
    const opts = {...geo, ...railCss('.shelf-rail'), snap: true, round: true};
    const fit = Math.floor((geo.view + 12 + 1) / (geo.width + 12));
    const expected = Math.min(STEP, fit);
    const cases = [[7], [10], [12], [30], [30, i => i % 3 !== 0]];
    const stepsByCase = [];
    for (const [n, hide] of cases) {
      const hidden = new Set(hide ? Array.from({length: n}, (_, i) => i).filter(hide) : []);
      if (n - hidden.size <= fit) continue;                 // fits: no arrows
      for (const dir of [1, -1]) {
        const {rail, next, prev: back, flush} = setup(n, 1, {...opts, hidden});
        const arrow = dir > 0 ? next : back;
        const order = () => rail.children.filter(c => !hidden.has(c.id)).map(c => c.id);
        const lead = () => rail.children.find(c => !hidden.has(c.id)
          && c.getBoundingClientRect().left >= -0.5).id;
        const total = order().length;
        let current = lead();
        const steps = new Set();
        for (let i = 0; i < 2 * total; i++) {
          const before = new Map(rail.children.map(c => [c.id, c.getBoundingClientRect().left]));
          arrow.listeners.click();
          // The click itself never moves a card on screen: only the glide does.
          for (const card of rail.children) {
            const was = before.get(card.id), now = card.getBoundingClientRect().left;
            if (was > -0.5 && was < geo.view - 0.5 && now > -0.5 && now < geo.view - 0.5) {
              assert.equal(now, was, `${n} titles: card ${card.id} jumped on click ${i}`);
            }
          }
          flush();
          assert.ok(rail.children.every(c => typeof c.id === 'number'), 'a copy stayed in the rail');
          assert.deepEqual(cutAtLeft(rail), [], `${n} titles, click ${i}: a card is cut at the left edge`);
          const now = lead();
          const ids = order();
          steps.add(((ids.indexOf(now) - ids.indexOf(current)) * dir + total) % total);
          current = now;
        }
        stepsByCase.push([n, hidden.size, dir, [...steps]]);
        assert.deepEqual([...steps], [expected],
          `${n} titles (${hidden.size} hidden), ${dir > 0 ? '">"' : '"<"'}: steps ${[...steps]}, expected ${expected}`);
      }
    }
    assert.ok(stepsByCase.length >= 6, 'the short and the long rails must both be checked');
  });
}

test('a click during a glide over copies finishes it first, with nothing left behind', () => {
  const {rail, next, flush, frame} = setup(9);     // 9 cards, 7 fit: shorter than a step
  next.listeners.click();
  frame(0);
  frame(170);
  next.listeners.click();                          // the copies of the first glide go here
  flush();
  assert.equal(rail.children.length, 9);
  assert.ok(rail.children.every(c => typeof c.id === 'number'), 'a copy stayed in the rail');
  assert.equal(new Set(rail.children.map(c => c.id)).size, 9);
});
