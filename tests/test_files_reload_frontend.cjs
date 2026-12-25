// "Aggiorna" on the File page: it always re-read the folder, but drew the same
// list again with no sign of having done anything.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function create(answer) {
  const elements = {}, requests = [], toasts = [], actions = {};
  const element = id => (elements[id] ??= {
    id, value: '', innerHTML: '', style: {}, dataset: {}, hidden: false,
    appendChild() {}, querySelectorAll: () => [],
  });
  const context = vm.createContext({
    window: {addEventListener() {}, t: key => key}, clearTimeout, setTimeout,
    document: {getElementById: element},
    api: {get: async path => { requests.push(path); return answer(path); }},
    escapeHtml: String, errText: e => e.message, syncHash() {},
    showToast: (text, kind) => toasts.push([text, kind]),
    registerActions: map => Object.assign(actions, map), registerPageHash() {},
  });
  const run = code => vm.runInContext(code, context);
  run(fs.readFileSync('app/static/page-files.js', 'utf8'));
  run('var __trees = []; renderFileTree = tree => __trees.push(tree); renderSearchResults = () => {}; renderDiskUsage = () => {};');
  return {run, requests, toasts, actions, element};
}

test('Aggiorna reads the folder again, draws it and says so', async () => {
  let files = [{path: 'a'}];
  const app = create(path => (path === '/api/files' ? files : {}));
  await app.run('loadFiles()');
  assert.equal(app.toasts.length, 0, 'entering the page says nothing');
  files = [{path: 'a'}, {path: 'b'}];
  const button = {disabled: false};
  const done = app.actions['files:reload']({}, button);
  assert.equal(button.disabled, true);
  await done;
  assert.equal(button.disabled, false);
  assert.equal(app.requests.filter(p => p === '/api/files').length, 2);
  assert.equal(app.run('__trees.at(-1).length'), 2);
  assert.deepEqual(app.toasts, [['ui.files.reloaded', 'success']]);
});

test('a failed read shows its error, not a success', async () => {
  const app = create(() => { throw new Error('U: non trovata'); });
  await app.actions['files:reload']({}, null);
  assert.match(app.element('files-left-pane').innerHTML, /U: non trovata/);
  assert.equal(app.toasts.length, 0);
});

test('after Aggiorna during a search, clearing the search shows the folder as it is now', async () => {
  let files = [{path: 'a'}];
  const app = create(path => (path === '/api/files' ? files : []));
  await app.run('loadFiles()');
  app.element('fm-search-input').value = 'film';
  await app.run("searchFiles('film')");
  files = [{path: 'a'}, {path: 'b'}];
  await app.actions['files:reload']({}, null);
  app.run('clearFmSearch()');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(app.run('__trees.at(-1).length'), 2);
});
