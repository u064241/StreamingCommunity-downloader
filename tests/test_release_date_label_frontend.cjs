// The arrival date shown on a coming-soon card and on its title page.
// (a) a YYYY-MM-DD release date becomes a short date in the panel language;
// (b) anything else (missing, year only, malformed) gives null, so the caller
//     falls back to the generic "coming soon" text instead of a wrong date.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const src = fs.readFileSync('app/static/app.js', 'utf8').replace(/\r\n/g, '\n');
const m = src.match(/function releaseDateLabel\(iso\) \{[\s\S]*?\n\}\n/);

function load(lang) {
  const sandbox = {document: {documentElement: {lang}}, Intl, Date, String};
  vm.createContext(sandbox);
  vm.runInContext(m[0], sandbox);
  return sandbox.releaseDateLabel;
}

test('a full release date is formatted in the panel language', () => {
  assert.ok(m, 'releaseDateLabel not found in app.js');
  const it = load('it');
  const en = load('en');
  assert.match(it('2027-03-14'), /14/);
  assert.match(it('2027-03-14'), /2027/);
  assert.match(en("2027-03-14"), /March/);
});

test('missing, year-only or malformed dates give null', () => {
  const f = load('it');
  assert.equal(f(null), null);
  assert.equal(f(''), null);
  assert.equal(f('2027'), null);
  assert.equal(f('27/03/2027'), null);
});
