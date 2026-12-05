const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function slice(file, from, to) {
  const source = fs.readFileSync(file, 'utf8');
  return source.slice(source.indexOf(from), source.indexOf(to));
}

const appCode = slice('app/static/app.js', 'function engineDismissKey', 'function _enginesDismissed');
const settingsCode = slice('app/static/page-settings.js', 'const ENGINE_ACTIONS', 'function renderEngines');

// Values from the vm realm: compare as plain JSON, not by prototype.
const plain = value => JSON.parse(JSON.stringify(value));

function load(code, extra = {}) {
  const context = vm.createContext({t: (key, values) => `${key}:${JSON.stringify(values || {})}`, ...extra});
  vm.runInContext(code, context);
  return context;
}

const banner = {
  ytdlp: {latest: '2026.12.01', installed: '2026.11.01', update_available: true, present: true},
  aria2: {latest: '1.37.0', installed: '1.37.0', update_available: false, present: true},
  ffmpeg: {managed: null, gpu_gaps: ['nvenc']},
  banner: ['ytdlp', 'ffmpeg'],
};

test('a dismissal ends when the offer changes', () => {
  const ctx = load(appCode);
  const first = ctx.enginesBannerItems(banner, []);
  assert.deepEqual(plain(first.map(i => i.key)), ['ytdlp', 'ffmpeg']);
  const dismissed = first.map(i => i.id);
  assert.deepEqual(plain(ctx.enginesBannerItems(banner, dismissed)), []);
  const newer = {...banner, ytdlp: {...banner.ytdlp, latest: '2026.12.20'}};
  assert.deepEqual(plain(ctx.enginesBannerItems(newer, dismissed).map(i => i.key)), ['ytdlp']);
});

test('no snapshot, no banner', () => {
  const ctx = load(appCode);
  assert.deepEqual(plain(ctx.enginesBannerItems(null, [])), []);
  assert.deepEqual(plain(ctx.enginesBannerItems({}, [])), []);
});

test('a row offers the update only when there is something to update', () => {
  const ctx = load(settingsCode);
  assert.equal(ctx.engineRowState('aria2', banner).button, null);
  assert.equal(ctx.engineRowState('ytdlp', banner).button, 'update');
  assert.equal(ctx.engineRowState('ffmpeg', banner).state, 'gap');
  assert.equal(ctx.engineRowState('ffmpeg', {ffmpeg: {gpu_gaps: []}}).button, null);
  assert.equal(ctx.engineRowState('aria2', {aria2: {present: false}}).button, 'install');
});

test('a failed check is shown as failed, not as installed', () => {
  const ctx = load(settingsCode);
  const row = ctx.engineRowState('ytdlp', {ytdlp: {present: true, error: 'offline'}});
  assert.equal(row.state, 'error');
  assert.equal(ctx.engineRowText(row), 'engines.state.error:{}');
});
