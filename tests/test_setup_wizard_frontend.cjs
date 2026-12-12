'use strict';
// First-run wizard: the rules it saves and when it opens (app/static/wizard.js).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

const source = fs.readFileSync('app/static/wizard.js', 'utf8').replace(/\r\n/g, '\n');

function load() {
  const context = {
    window: {},
    console,
    document: {readyState: 'complete', getElementById: () => null, querySelectorAll: () => [],
      addEventListener() {}},
  };
  vm.createContext(context);
  vm.runInContext(source, context);
  return context;
}

test('a plain copy saves no quality and marks the wizard done', () => {
  const app = load();
  const payload = app.wizardSettingsPayload({conversion: 'copy', quality: 'high'});
  assert.deepEqual(JSON.parse(JSON.stringify(payload)), {
    video_conversion: 'copy', output_container: 'mkv', subtitle_mode: 'embed',
    video_cpu_fallback: true, first_run_completed: true,
  });
});

test('a conversion saves its quality, MP4 container and CPU fallback', () => {
  const app = load();
  const payload = JSON.parse(JSON.stringify(app.wizardSettingsPayload({conversion: 'hevc', quality: 'compact'})));
  assert.deepEqual(payload, {
    video_conversion: 'hevc', output_container: 'mp4', subtitle_mode: 'embed',
    video_cpu_fallback: true, video_quality: 'compact', first_run_completed: true,
  });
});

test('external subtitles and a switched-off CPU fallback are saved as chosen', () => {
  const app = load();
  const payload = JSON.parse(JSON.stringify(app.wizardSettingsPayload(
    {conversion: 'hevc', quality: 'balanced', subtitles: 'external', cpuFallback: false})));
  assert.equal(payload.subtitle_mode, 'external');
  assert.equal(payload.video_cpu_fallback, false);
});

test('the wizard opens only while the settings say it is not done', () => {
  const app = load();
  assert.equal(app.wizardNeeded({first_run_completed: false}), true);
  assert.equal(app.wizardNeeded({}), true);
  assert.equal(app.wizardNeeded({first_run_completed: true}), false);
  assert.equal(app.wizardNeeded(null), false);
});

test('five questions in order, then the summary', () => {
  const app = load();
  const order = JSON.parse(JSON.stringify(app.wizardStepOrder()));
  assert.deepEqual(order, ['welcome', 'folder', 'conversion', 'hardware', 'profile', 'engines', 'summary']);
});

test('the source profile offered here never includes Libero', () => {
  const body = source.match(/const WIZARD_PROFILES = \[([^\]]*)\]/);
  assert.ok(body, 'WIZARD_PROFILES missing');
  assert.doesNotMatch(body[1], /free/);
});
