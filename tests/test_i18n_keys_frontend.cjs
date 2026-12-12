// Every interface key referenced by the templates (data-i18n, data-i18n-*)
// and by the page scripts (t('key') with a literal key) must exist in the
// catalog, so no label falls back to its bare key in either language.
'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {loadCatalog} = require('./fixtures/i18n_catalog.cjs');

const root = path.join(__dirname, '..');

function files(dir, extension) {
  return fs.readdirSync(dir, {withFileTypes: true}).flatMap(entry => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'vendor' ? [] : files(full, extension);
    return entry.name.endsWith(extension) ? [full] : [];
  });
}

function referencedKeys() {
  const keys = new Map();
  const add = (key, file) => { if (!keys.has(key)) keys.set(key, path.relative(root, file)); };
  for (const file of files(path.join(root, 'app', 'templates'), '.html')) {
    const html = fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '');
    for (const match of html.matchAll(/\sdata-i18n(?:-(?:title|placeholder|aria-label))?="([^"{}]+)"/g)) add(match[1], file);
  }
  for (const file of files(path.join(root, 'app', 'static'), '.js')) {
    if (path.basename(file) === 'i18n.js') continue;
    const js = fs.readFileSync(file, 'utf8').replace(/^\s*\/\/.*$/gm, '');
    // A key ending in a dot is a prefix completed at run time: not checkable here.
    for (const match of js.matchAll(/(?:^|[^\w.])(?:window\.t|scLanguage\.t|t)\(\s*(['"])([\w.-]*\w)\1/g)) add(match[2], file);
  }
  return keys;
}

test('every referenced interface key exists in Italian and English', () => {
  const keys = referencedKeys();
  assert.ok(keys.size > 100, `only ${keys.size} keys found: the scan is broken`);
  for (const language of ['it', 'en']) {
    const t = loadCatalog(language).t;
    // Plural-only keys (key.one / key.other) resolve once a count is given.
    const missing = [...keys].filter(([key]) => t(key) === key && t(key, {count: 2}) === key).map(([key, file]) => `${key} (${file})`);
    assert.deepEqual(missing, [], `${language}: keys missing from the catalog`);
  }
});

test('English values are not Italian fallbacks for the panel keys', () => {
  const it = loadCatalog('it').t;
  const en = loadCatalog('en').t;
  // Identical on purpose: names, units and formats shared by both languages.
  const same = new Set(['ui.lib.type.anime', 'ui.files.audioTracks']);
  const untranslated = [...referencedKeys().keys()]
    .filter(key => key.startsWith('ui.') && !same.has(key) && it(key) === en(key));
  assert.deepEqual(untranslated, []);
});
