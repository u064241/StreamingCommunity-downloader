// The Downloads page resyncs when the stream names a job it has no card for
// (its job_created was dropped by the server's drop-oldest fan-out).
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function create(serverJobs) {
  const requests = [], renders = [];
  let source = null;
  class FakeEventSource {
    constructor(url) { this.url = url; source = this; }
    close() {}
  }
  const el = {textContent:'', style:{}};
  const context = vm.createContext({
    console, Promise, Map, Set, setTimeout, clearTimeout,
    window:{addEventListener(){}, t:key=>key},
    document:{getElementById:()=>null, querySelector:()=>el},
    EventSource:FakeEventSource,
    api:{get:async path=>{requests.push(path); return serverJobs;}},
    registerActions(){}, registerPageHash(){},
  });
  const run = code=>vm.runInContext(code, context);
  run('var _jobs = new Map(); var _jobPhases = {};');
  run(fs.readFileSync('app/static/page-downloads.js', 'utf8'));
  context.__renders = renders;
  run('renderAllJobCards = () => __renders.push([..._jobs.keys()]); updateActiveBadge = () => {};');
  run('connectGlobalStream()');
  const send = msg => source.onmessage({data:JSON.stringify(msg)});
  return {run, requests, renders, send};
}

test('a progress frame for an unknown job re-reads /api/jobs once and adds the card', async()=>{
  const app = create([{job_id:'old', status:'done'}, {job_id:'new', status:'running'}]);
  app.send({type:'snapshot', jobs:[{job_id:'old', status:'done'}]});
  app.send({type:'progress', job_id:'new', phase:'video', pct:12.5, current:5, total:40});
  await app.run('_resyncPending');
  assert.deepEqual(app.requests, ['/api/jobs']);
  assert.equal(app.run("_jobs.has('new')"), true);
  assert.equal(JSON.stringify(app.renders.at(-1)), JSON.stringify(['old', 'new']));

  // Known now: the next frame updates it, no further request.
  app.send({type:'progress', job_id:'new', phase:'video', pct:20, current:8, total:40});
  assert.equal(app.run("_jobs.get('new').progress.pct"), 20);
  assert.deepEqual(app.requests, ['/api/jobs']);
});

test('a job the server no longer lists is tried once, not on every frame', async()=>{
  const app = create([]);
  app.send({type:'snapshot', jobs:[]});
  app.send({type:'status', job_id:'gone', phase:'converting'});
  await app.run('_resyncPending');
  app.send({type:'progress', job_id:'gone', phase:'converting', pct:50});
  app.send({type:'job_status', job_id:'gone', status:'running'});
  await app.run('_resyncPending');
  assert.deepEqual(app.requests, ['/api/jobs']);
});

test('known jobs never trigger a resync', async()=>{
  const app = create([]);
  app.send({type:'snapshot', jobs:[{job_id:'a', status:'running'}]});
  app.send({type:'progress', job_id:'a', phase:'video', pct:1});
  app.send({type:'status', job_id:'a', phase:'converting'});
  await app.run('_resyncPending');
  assert.deepEqual(app.requests, []);
});

test('Pulisci errori removes the job failed on a missing destination, not one in line', async()=>{
  const app = create([]);
  const deleted = [];
  app.run('scConfirm = async () => true');
  app.run('api').del = async path => { deleted.push(path); };
  app.send({type:'snapshot', jobs:[{job_id:'a', status:'running'}, {job_id:'b', status:'queued'}]});
  app.send({type:'error', job_id:'a', message:"[WinError 3] Impossibile trovare il percorso specificato: 'U:'"});
  await app.run('clearErrors()');
  assert.deepEqual(deleted, ['/api/download/a']);
  assert.equal(app.run("[..._jobs.keys()].join()"), 'b');
});

test('the phase badge follows audio progress frames, with no status event', () => {
  const app = create([]);
  app.run("var __badge = {className:'', textContent:''}; var __card = {style:{}};");
  app.run("document.getElementById = id => id === 'job-badge-a' ? __badge : id === 'job-card-a' ? __card : null;");
  app.send({type:'snapshot', jobs:[{job_id:'a', status:'running'}]});
  app.send({type:'progress', job_id:'a', phase:'video', pct:40});
  app.send({type:'progress', job_id:'a', phase:'audio_eng', pct:10});
  // The top badge stays the generic audio step; the language is on the bottom line.
  assert.equal(app.run('__badge.textContent'), 'ui.phase.audio');
  assert.match(app.run('__badge.className'), /bg-teal-lt/);
  app.send({type:'progress', job_id:'a', phase:'audio_eng', pct:20});
  // The top badge stays the generic audio step; the language is on the bottom line.
  assert.equal(app.run('__badge.textContent'), 'ui.phase.audio');
});

// ── Pausa ────────────────────────────────────────────────────────────────────

function pauseApp(jobs) {
  const app = create([]);
  const posts = [], asked = [];
  app.run("can = () => true; escapeHtml = String; confirmed = true; showToast = () => {};");
  app.run('api').post = async path => { posts.push(path); return {paused: 1}; };
  app.run('globalThis').__asked = asked;
  app.run('scConfirm = async msg => { __asked.push(msg); return confirmed; }');
  app.send({type:'snapshot', jobs});
  return {...app, posts, asked,
    group: () => app.run("_buildJobGroup('b', 'Film', [..._jobs.values()])"),
    card: id => app.run(`_buildJobCard(_jobs.get('${id}'))`)};
}

test('a film group, running alone, offers Pausa on the heading and on its card', () => {
  const app = pauseApp([{job_id:'a', type:'film', title:'Film', status:'running', batch_id:'b'}]);
  assert.match(app.group(), /jobs:pauseGroup/);
  assert.doesNotMatch(app.group(), /jobs:resumeGroup/);
  assert.match(app.card('a'), /jobs:pause"/, 'a film pauses on its own card too');
  app.send({type:'job_status', job_id:'a', status:'paused'});
  assert.match(app.group(), /jobs:resumeGroup/);
  assert.match(app.group(), /jobs:cancelGroup/);
  assert.doesNotMatch(app.group(), /jobs:pauseGroup/);
});

test('a season with nothing left in line still offers Pausa', () => {
  const app = pauseApp([{job_id:'a', title:'E1', status:'done', batch_id:'b'},
    {job_id:'c', title:'E2', status:'running', batch_id:'b'}]);
  assert.match(app.group(), /jobs:pauseGroup/);
});

test('a conversion offers no Pausa', () => {
  const app = pauseApp([{job_id:'a', type:'film', title:'Film', status:'running', batch_id:'b'}]);
  app.send({type:'status', job_id:'a', phase:'converting'});
  assert.doesNotMatch(app.group(), /jobs:pauseGroup/);
});

test('a download with no group has its own Pausa and Riprendi', async () => {
  const app = pauseApp([{job_id:'a', title:'E1', status:'running'}, {job_id:'c', title:'E2', status:'paused'},
    {job_id:'d', title:'E3', status:'queued'}, {job_id:'e', title:'E4', status:'done'}]);
  assert.match(app.card('a'), /data-action="jobs:pause"/);
  assert.match(app.card('d'), /data-action="jobs:pause"/);
  assert.match(app.card('c'), /data-action="jobs:resume"/);
  assert.doesNotMatch(app.card('e'), /jobs:pause|jobs:resume/);
  await app.run("pauseJob('a')");
  await app.run("resumeJob('c')");
  assert.deepEqual(app.posts, ['/api/download/a/pause', '/api/download/c/resume']);
});

test('pausing a download in progress asks first; holding back waiting ones does not', async () => {
  const app = pauseApp([{job_id:'a', title:'Film', status:'running', batch_id:'b'}]);
  app.run('confirmed = false');
  await app.run("pauseJobGroup('b')");
  assert.deepEqual([app.asked.length, app.posts.length], [1, 0]);
  app.send({type:'job_created', job:{job_id:'c', title:'E2', status:'queued', batch_id:'b'}});
  await app.run("pauseJobGroup('b')");
  assert.deepEqual([app.asked.length, app.posts.length], [1, 1]);
});
