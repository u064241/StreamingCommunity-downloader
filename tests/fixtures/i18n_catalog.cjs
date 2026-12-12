// Loads app/static/i18n.js in a bare VM and returns its translate function,
// for frontend tests that render real interface text.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SOURCE = path.join(__dirname, '..', '..', 'app', 'static', 'i18n.js');

function loadCatalog(language = 'it') {
  const window = {dispatchEvent() {}};
  const context = vm.createContext({
    window,
    document: {addEventListener() {}, querySelectorAll: () => [], documentElement: {}},
    navigator: {language},
    localStorage: {getItem: () => language, setItem() {}},
    CustomEvent: class {},
    Intl,
  });
  vm.runInContext(fs.readFileSync(SOURCE, 'utf8'), context);
  window.scLanguage.apply(language);
  return window;
}

module.exports = {loadCatalog};
