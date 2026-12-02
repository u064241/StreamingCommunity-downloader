// Card size and hover zoom of the home/search rails, closer to the source:
// wider cards in the rail and a contained zoom. The values are read from
// pages.css, so this checks the real stylesheet, and the hover script that
// keeps an enlarged edge card inside its rail must use the same zoom.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const css = fs.readFileSync('app/static/css/pages.css', 'utf8').replace(/\r\n/g, '\n');
const js = fs.readFileSync('app/static/page-search.js', 'utf8');

function rule(selector, from = 0) {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const m = css.slice(from).match(new RegExp(`(?:^|\\n)\\s*${esc}\\s*\\{([^}]*)\\}`));
  return m ? m[1] : '';
}
const desktop = css.indexOf('@media (min-width: 992px)');

test('hover zoom is contained (no more than 1.12x) with a small lift', () => {
  const body = rule('.result-card:hover');
  const m = body.match(/translateY\((-?[\d.]+)px\)\s*scale\(([\d.]+)\)/);
  assert.ok(m, body);
  assert.ok(Number(m[2]) > 1 && Number(m[2]) <= 1.12, `scale ${m[2]}`);
  assert.ok(Math.abs(Number(m[1])) <= 8, `lift ${m[1]}px`);
});

test('the edge guard grows by the same half-zoom the CSS applies', () => {
  const scale = Number(rule('.result-card:hover').match(/scale\(([\d.]+)\)/)[1]);
  const growth = Number(js.match(/const growth = card\.offsetWidth \* ([\d.]+);/)[1]);
  assert.ok(Math.abs(growth - (scale - 1) / 2) < 1e-9, `growth ${growth} vs scale ${scale}`);
});

test('rail cards are wider than before (desktop >= 230 px, small screens >= 180 px)', () => {
  const base = Number(rule('.shelf-item').match(/width:\s*(\d+)px/)[1]);
  const wide = Number(rule('.shelf-item', desktop).match(/width:\s*(\d+)px/)[1]);
  assert.ok(base >= 180, `base ${base}`);
  assert.ok(wide >= 230, `desktop ${wide}`);
});

// Top 10 and "Aggiunti di recente" show a vertical 2:3 poster (2026-12-02).
// Kept at the 16:9 card width it would stand 1.5x that width (276/360 px) and
// make its row far taller than the others; it is two thirds as wide instead,
// so the poster is exactly as tall as the 16:9 card is wide.
test('the vertical poster stands as tall as the 16:9 card is wide', () => {
  const sizes = from => {
    const body = rule('.shelf-item', from);
    return {card: Number(body.match(/width:\s*(\d+)px/)[1]),
            poster: Number(body.match(/--shelf-poster-w:\s*(\d+)px/)[1])};
  };
  for (const {card, poster} of [sizes(0), sizes(desktop)]) {
    assert.ok(Math.abs(poster * 1.5 - card) <= 3, `poster ${poster}px for card ${card}px`);
  }
  assert.match(rule('.shelf-item.shelf-item-ranked'), /width: calc\(var\(--shelf-poster-w\) \+ var\(--rank-gutter\)\)/);
});
