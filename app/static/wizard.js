/* First-run wizard: five short steps for someone who is not an expert.
   Every step can be skipped and every answer has a working default. The
   wizard writes only what the user saw on its step, and it never starts a
   download or sends a request to the source site. Reopened from
   Impostazioni > Generali ("Configurazione guidata"). */

// Pure helpers first: they hold the rules, the DOM code below only shows them.

// Settings the conversion step saves. "Compatibile" means H.265 in MP4, so the
// container follows the format. The quality only means something when the
// video is converted, so it is left out for a plain copy. The CPU fallback is
// always written explicitly: a GPU that fails mid-conversion then still ends in
// a valid file, and the choice survives later updates.
function wizardConversionPayload(answers) {
  const payload = {
    video_conversion: answers.conversion,
    output_container: answers.conversion === 'hevc' ? 'mp4' : 'mkv',
    subtitle_mode: answers.subtitles === 'external' ? 'external' : 'embed',
    video_cpu_fallback: answers.cpuFallback !== false,
  };
  if (answers.conversion !== 'copy') payload.video_quality = answers.quality;
  return payload;
}

// Settings that a finished wizard sends.
function wizardSettingsPayload(answers) {
  return {...wizardConversionPayload(answers), first_run_completed: true};
}

// The wizard opens on first run only: no settings yet means a new install
// (the server counts saved settings as "already set up").
function wizardNeeded(settings) {
  return !!settings && settings.first_run_completed !== true;
}

// Profiles the wizard may pick. "Libero" needs an explicit consent that
// belongs to Impostazioni, so it is not offered here.
const WIZARD_PROFILES = ['conservative', 'balanced'];

function wizardStepOrder() {
  return ['welcome', 'folder', 'conversion', 'hardware', 'profile', 'engines', 'summary'];
}

(function wizardUi() {
  const state = {
    open: false,
    step: 'welcome',
    folder: '',
    folderLoaded: false,
    canBrowse: false,
    conversion: 'hevc',
    quality: 'balanced',
    subtitles: 'embed',
    cpuFallback: true,
    profile: 'conservative',
    hardware: null,
    busy: false,
  };

  function el(id) { return document.getElementById(id); }
  function tr(key, params) { return typeof window.t === 'function' ? window.t(key, params) : key; }
  function esc(value) { return typeof escapeHtml === 'function' ? escapeHtml(String(value ?? '')) : String(value ?? ''); }

  function setFeedback(text, kind = 'danger') {
    const box = el('wizard-feedback');
    if (!box) return;
    box.textContent = text || '';
    box.className = `wizard-feedback text-${kind}`;
    box.hidden = !text;
  }

  function errorText(error) {
    return (error && (error.detail || error.message)) || tr('common.error');
  }

  function setBusy(busy) {
    state.busy = busy;
    document.querySelectorAll('#wizard-modal button').forEach(btn => { btn.disabled = busy; });
  }

  function render() {
    const order = wizardStepOrder();
    const index = order.indexOf(state.step);
    document.querySelectorAll('#wizard-modal [data-wizard-step]').forEach(section => {
      section.hidden = section.dataset.wizardStep !== state.step;
    });
    const bar = el('wizard-progress');
    if (bar) bar.style.width = `${Math.round((index / (order.length - 1)) * 100)}%`;
    const back = el('wizard-back');
    if (back) back.hidden = index <= 0;
    const next = el('wizard-next');
    if (next) next.textContent = state.step === 'summary' ? tr('wizard.finish') : tr('wizard.next');
    setFeedback('');
    if (state.step === 'folder') loadFolder();
    if (state.step === 'conversion') renderConversion();
    if (state.step === 'hardware') renderHardware();
    if (state.step === 'profile') renderProfile();
    if (state.step === 'summary') renderSummary();
  }

  function renderConversion() {
    const conv = el('wizard-conversion');
    const qual = el('wizard-quality');
    const subs = el('wizard-subtitles');
    const cpu = el('wizard-cpu-fallback');
    // A saved H.264 choice from Impostazioni has no option here: add it, so the
    // select shows what is really saved instead of a blank.
    if (conv && state.conversion === 'h264' && !conv.querySelector('option[value="h264"]')) {
      conv.add(new Option('H.264', 'h264'));
    }
    if (conv) conv.value = state.conversion;
    if (qual) {
      qual.value = state.quality;
      qual.disabled = state.conversion === 'copy';
    }
    if (subs) subs.value = state.subtitles;
    if (cpu) {
      cpu.checked = state.cpuFallback;
      cpu.disabled = state.conversion === 'copy';
    }
  }

  function renderProfile() {
    document.querySelectorAll('#wizard-modal [name="wizard-profile"]').forEach(input => {
      input.checked = input.value === state.profile;
    });
  }

  function renderHardware() {
    const box = el('wizard-hardware-result');
    if (!box) return;
    if (!state.hardware) {
      box.innerHTML = `<p class="text-muted mb-0">${esc(tr('wizard.hardware.idle'))}</p>`;
      return;
    }
    const applied = state.hardware.applied || {};
    const reasons = (applied.reasons || []).map(r => `<li>${esc(r)}</li>`).join('');
    box.innerHTML = `<p class="mb-1"><strong>${esc(tr('wizard.hardware.result', {profile: applied.label || ''}))}</strong></p>` +
      (reasons ? `<ul class="mb-0">${reasons}</ul>` : '');
    const rec = state.hardware.recommendations || {};
    if (rec.preset && WIZARD_PROFILES.includes(rec.preset)) state.profile = rec.preset;
  }

  function renderSummary() {
    const box = el('wizard-summary');
    if (!box) return;
    const profileLabel = {conservative: tr('wizard.profile.conservative'), balanced: tr('wizard.profile.balanced')}[state.profile] || state.profile;
    const convLabel = {copy: tr('wizard.conversion.copy'), h264: 'H.264', hevc: tr('wizard.conversion.hevc')}[state.conversion] || state.conversion;
    const qualLabel = {high: tr('wizard.quality.high'), balanced: tr('wizard.quality.balanced'), compact: tr('wizard.quality.compact')}[state.quality] || state.quality;
    const subsLabel = state.subtitles === 'external' ? tr('wizard.subtitles.external') : tr('wizard.subtitles.embed');
    box.innerHTML = `
      <dt>${esc(tr('wizard.summary.folder'))}</dt><dd>${esc(state.folder || '—')}</dd>
      <dt>${esc(tr('wizard.summary.conversion'))}</dt><dd>${esc(convLabel)}${state.conversion === 'copy' ? '' : ` · ${esc(qualLabel)}`}</dd>
      <dt>${esc(tr('wizard.summary.subtitles'))}</dt><dd>${esc(subsLabel)}</dd>
      <dt>${esc(tr('wizard.summary.profile'))}</dt><dd>${esc(profileLabel)}</dd>`;
  }

  async function loadFolder() {
    if (state.folderLoaded) return;
    try {
      const data = await api.get('/api/domain/download-directory');
      state.folder = data.path;
      state.canBrowse = !!data.can_browse;
      state.folderLoaded = true;
      if (el('wizard-folder')) el('wizard-folder').value = state.folder;
      if (el('wizard-browse')) el('wizard-browse').hidden = !state.canBrowse;
    } catch (e) {
      setFeedback(errorText(e));
    }
  }

  // Each step saves what it owns when the user presses Avanti, so going back
  // or closing the wizard never leaves a half-applied answer behind.
  async function saveStep() {
    if (state.step === 'folder') {
      const value = (el('wizard-folder')?.value || '').trim();
      if (value && value !== state.folder) {
        const data = await api.put('/api/domain/download-directory', {path: value});
        state.folder = data.path;
        if (el('wizard-folder')) el('wizard-folder').value = data.path;
      }
    }
    if (state.step === 'conversion') {
      state.conversion = el('wizard-conversion')?.value || 'copy';
      state.quality = el('wizard-quality')?.value || 'balanced';
      state.subtitles = el('wizard-subtitles')?.value || 'embed';
      state.cpuFallback = !!el('wizard-cpu-fallback')?.checked;
      await api.put('/api/domain/settings', wizardConversionPayload(state));
    }
    if (state.step === 'profile') {
      const picked = document.querySelector('#wizard-modal [name="wizard-profile"]:checked');
      if (picked && picked.value !== state.profile) state.profile = picked.value;
      await api.post('/api/domain/performance-preset', {preset: state.profile});
    }
    if (state.step === 'summary') {
      await api.put('/api/domain/settings', wizardSettingsPayload(state));
      close();
    }
  }

  function stepIndex(step) { return wizardStepOrder().indexOf(step); }

  async function next() {
    if (state.busy) return;
    setBusy(true);
    try {
      await saveStep();
      if (state.step !== 'summary') {
        state.step = wizardStepOrder()[stepIndex(state.step) + 1];
        render();
      }
    } catch (e) {
      setFeedback(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function back() {
    const index = stepIndex(state.step);
    if (index > 0) { state.step = wizardStepOrder()[index - 1]; render(); }
  }

  // Skipping marks the wizard as done: it never comes back on its own. The
  // same steps stay reachable from Impostazioni.
  async function skip() {
    if (state.busy) return;
    setBusy(true);
    try {
      await api.put('/api/domain/settings', {first_run_completed: true});
      close();
    } catch (e) {
      setFeedback(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  async function analyseHardware() {
    setBusy(true);
    setFeedback(tr('wizard.hardware.running'), 'muted');
    try {
      state.hardware = await api.post('/api/domain/hardware/diagnose', {});
      setFeedback('');
      renderHardware();
    } catch (e) {
      setFeedback(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function open(startStep = 'welcome') {
    const modal = el('wizard-modal');
    if (!modal) return;
    state.open = true;
    state.step = startStep;
    state.folderLoaded = false;
    state.hardware = null;
    showModal('wizard-modal');
    loadCurrentSettings().finally(render);
  }

  async function loadCurrentSettings() {
    try {
      const s = await api.get('/api/domain/settings');
      // First run: nothing saved yet, so the wizard proposes the compatible
      // format. The server's "copy" there is only the plain default.
      const firstRun = wizardNeeded(s);
      const saved = s.video_conversion || 'copy';
      state.conversion = firstRun && saved === 'copy' ? 'hevc' : saved;
      state.quality = s.video_quality || 'balanced';
      state.subtitles = s.subtitle_mode === 'external' ? 'external' : 'embed';
      state.cpuFallback = s.video_cpu_fallback !== false;
    } catch (_) { /* keep the defaults already in state */ }
  }

  function close() {
    state.open = false;
    hideModal('wizard-modal');
  }

  function bind() {
    el('wizard-next')?.addEventListener('click', next);
    el('wizard-back')?.addEventListener('click', back);
    el('wizard-skip')?.addEventListener('click', skip);
    el('wizard-reopen')?.addEventListener('click', () => open('welcome'));
    el('wizard-analyse')?.addEventListener('click', analyseHardware);
    el('wizard-conversion')?.addEventListener('change', () => {
      state.conversion = el('wizard-conversion').value;
      renderConversion();
    });
    el('wizard-open-engines')?.addEventListener('click', () => {
      close();
      if (typeof openSettingsPage === 'function') openSettingsPage('download');
    });
    el('wizard-browse')?.addEventListener('click', async () => {
      setBusy(true);
      try {
        const result = await api.post('/api/domain/download-directory/browse', {path: el('wizard-folder').value.trim()});
        if (result?.path) el('wizard-folder').value = result.path;
      } catch (e) {
        setFeedback(errorText(e));
      } finally {
        setBusy(false);
      }
    });
  }

  // Shown at boot for a manager when the settings say the wizard is not done.
  async function maybeStart() {
    if (typeof can !== 'function' || !can('MANAGE_SETTINGS')) return;
    try {
      const s = await api.get('/api/domain/settings');
      if (wizardNeeded(s)) open('welcome');
    } catch (_) { /* no wizard when the settings cannot be read */ }
  }

  window.wizardSettingsPayload = wizardSettingsPayload;
  window.wizardNeeded = wizardNeeded;
  window.wizardStepOrder = wizardStepOrder;
  window.openSetupWizard = () => open('welcome');
  window.startSetupWizard = maybeStart;
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bind);
  } else {
    bind();
  }
})();
