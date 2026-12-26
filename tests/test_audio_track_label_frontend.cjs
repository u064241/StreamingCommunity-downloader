// The bottom line of a job card names the audio track being fetched, and every
// audio_<lang> phase belongs to the single "audio" step of the rail.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function load() {
  const el = {textContent:'', style:{}};
  const context = vm.createContext({
    console, Promise, Map, Set, setTimeout, clearTimeout,
    window:{addEventListener(){}, t:key=>key},
    document:{getElementById:()=>null, querySelector:()=>el, addEventListener(){}},
    escapeHtml:s=>String(s), formatSize:b=>b+' B', fmtEta:s=>s+'s', EventSource:class {}, api:{get:async()=>[]}, registerActions(){}, registerPageHash(){},
  });
  const run = code=>vm.runInContext(code, context);
  run('var _jobs = new Map(); var _jobPhases = {};');
  run(fs.readFileSync('app/static/page-downloads.js', 'utf8'));
  return run;
}

test('the bottom line names the audio track while it downloads', () => {
  const run = load();
  const info = run(`_jobInfoText({phase:'audio_ita', bytes_done:2048, bytes_total:null, bytes_speed:0, pct:40}, 'running')`);
  assert.ok(info.startsWith('ui.phase.audio ITA · '), info);
});

test('a non-audio phase gets no language on the bottom line', () => {
  const run = load();
  const info = run(`_jobInfoText({phase:'video', bytes_done:0, pct:10}, 'running')`);
  assert.equal(/ITA|ENG/.test(info), false, info);
});

test('every audio_<lang> phase lights the single audio step', () => {
  const run = load();
  assert.equal(run(`_stepOf('audio_eng')`), 'audio');
  assert.equal(run(`_stepOf('video')`), 'video');
  const html = run(`_buildStepsHtml('j1', ['video','joining','audio','merging','done'], 'audio_eng', 'running')`);
  assert.match(html, /data-phase="audio"[^>]*>[^<]*<\/span>/);
  assert.match(html, /class="jp active" data-phase="audio"/);
});
