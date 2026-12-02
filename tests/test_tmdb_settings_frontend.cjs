// The English synopsis switch (TMDB key):
// (a) the title page asks for the English synopsis only when the panel is in English,
//     and asks again when the language changes;
// (b) the settings section has every element the script uses, and its labels exist in both languages;
// (c) the key field is never filled back in from the server.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const read = file => fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n');
const titleJs = read('app/static/page-title.js');
const settingsJs = read('app/static/page-settings.js');
const settingsHtml = read('app/templates/pages/_settings.html');
const i18n = read('app/static/i18n.js');

test('(a) the title page sends the language, and refetches on a language change', () => {
  assert.match(titleJs, /lang: scLanguage\.current\(\) === 'en' \? 'en' : 'it'/);
  assert.match(titleJs, /window\.addEventListener\('sc:language-changed'/);
  // Anime has no TMDB id on this path: the listener leaves it alone.
  assert.match(titleJs, /_tp\.type === 'anime' \|\|/);
});

test('(b) every element the settings script uses exists in the template', () => {
  for (const id of ['tmdb-key-status', 'setting-tmdb-key', 'tmdb-clear-btn', 'tmdb-feedback']) {
    assert.match(settingsHtml, new RegExp(`id="${id}"`), id);
    assert.ok(settingsJs.includes(`'${id}'`), id);
  }
  for (const action of ['cfg:saveTmdbKey', 'cfg:clearTmdbKey']) {
    assert.match(settingsHtml, new RegExp(`data-action="${action}"`), action);
    assert.match(settingsJs, new RegExp(`'${action}'`), action);
  }
});

test('(b) the settings labels exist in both languages', () => {
  const keys = [...settingsHtml.matchAll(/data-i18n="(settings\.tmdb\.[^"]+)"/g)].map(m => m[1]);
  const scriptKeys = [...settingsJs.matchAll(/t\('(settings\.tmdb\.[^']+)'/g)].map(m => m[1]);
  for (const key of new Set([...keys, ...scriptKeys])) {
    const line = i18n.split('\n').find(l => l.includes(`"${key}": {`));
    assert.ok(line, `${key} missing from i18n.js`);
    assert.match(line, /it: "/, key);
    assert.match(line, /en: "/, key);
  }
});

test('(c) the key field is cleared after saving and never filled from the server', () => {
  const body = settingsJs.slice(settingsJs.indexOf('async function loadTmdbKeyStatus'),
    settingsJs.indexOf('async function clearTmdbKey'));
  assert.doesNotMatch(body, /\.value\s*=(?!\s*'')/, 'the field is only ever emptied');
  assert.match(settingsJs, /input\.value = '';/);
});
