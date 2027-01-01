// One way to call the panel's API.
//
// Every call site used to hand-roll the same four steps: build the URL, set
// the JSON headers, parse with safeJson, then branch on res.ok and dig the
// message out of the payload. Eighty-one of them, each slightly different,
// and the ones that forgot the last step reported "[object Object]".
//
// Loaded after core.js, which installs the fetch wrapper that carries the
// CSRF token and redirects on 401. This builds on that rather than replacing
// it, so calls written before it existed keep working unchanged.

// The API answers with Italian sentences. The ones the panel shows are
// translated here when the UI is in English; anything else goes through as sent.
const SERVER_DETAIL_EN = {
  "Nessun dominio configurato": "No domain configured",
  "Richiesta non trovata": "Request not found",
  "Download non avviato": "Download not started",
  "ep_index out of range": "Episode index out of range",
  "Permesso negato": "Permission denied",
  "Nessun file selezionato": "No file selected",
  "Cartella di destinazione non esiste": "Destination folder does not exist",
  "Azione consentita solo dal pannello locale": "Action allowed only from the local panel",
  "Visione non disponibile per questa sorgente": "Watching is not available for this source",
  "Tutti gli episodi sono già in libreria": "All episodes are already in the library",
  "Troppe conversioni di sottotitoli in corso, riprova": "Too many subtitle conversions running, try again",
  "Tipo non valido": "Invalid type",
  "Stagione ed episodio sono obbligatori": "Season and episode are required",
  "Spostamento fallito": "Move failed",
  "Specificare dest_dir_path, dest_abs_path o library_name": "Specify dest_dir_path, dest_abs_path or library_name",
  "Sorgente in pausa: riprova più tardi": "Source paused: try again later",
  "Solo una richiesta in stato 'needs_attention' può essere corretta": "Only a request in 'needs_attention' state can be corrected",
  "Rinomina fallita": "Rename failed",
  "Questo download non è in pausa": "This download is not paused",
  "Questo download non si può mettere in pausa": "This download cannot be paused",
  "Query troppo corta (min 2 caratteri)": "Query too short (min 2 characters)",
  "Player di sistema non disponibile": "System player not available",
  "Numero episodio obbligatorio": "Episode number is required",
  "Non puoi spostare una cartella dentro se stessa": "You cannot move a folder into itself",
  "Nome non valido": "Invalid name",
  "Nome file non valido": "Invalid file name",
  "Nessun episodio in questa stagione": "No episodes in this season",
  "Nessun episodio disponibile sulla fonte": "No episodes available from the source",
  "Nessun download in pausa in questo gruppo": "No paused download in this group",
  "Nessun download da mettere in pausa in questo gruppo": "No download to pause in this group",
  "Nessun download da annullare in questo gruppo": "No download to cancel in this group",
  "Nessun dominio proposto": "No domain proposed",
  "Limite orario locandine raggiunto": "Hourly poster limit reached",
  "La scelta cartella nativa è disponibile solo su Windows.": "The native folder picker is available only on Windows.",
  "Job non trovato": "Job not found",
  "Job non trovato o non in stato programmato": "Job not found or not in scheduled state",
  "Job non trovato o non fallito": "Job not found or not failed",
  "Invalid subtitle stream": "Invalid subtitle stream",
  "Invalid path": "Invalid path",
  "Impossibile leggere gli episodi dalla fonte": "Cannot read episodes from the source",
  "Impossibile avviare FFmpeg": "Cannot start FFmpeg",
  "Image not found": "Image not found",
  "Il percorso della libreria non esiste": "The library path does not exist",
  "Il genere richiede una sorgente singola": "The genre requires a single source",
  "Il dominio proposto è cambiato: ricarica la pagina": "The proposed domain changed: reload the page",
  "Il backup contiene campi non supportati": "The backup contains unsupported fields",
  "Identificativo titolo non valido": "Invalid title ID",
  "Identificativo non valido": "Invalid ID",
  "Genere non disponibile per questa sorgente": "Genre not available for this source",
  "Formato non riproducibile": "Format not playable",
  "Fonte o tipo non validi": "Invalid source or type",
  "Fonte e tipo non corrispondono": "Source and type do not match",
  "File not found": "File not found",
  "FFmpeg non disponibile": "FFmpeg not available",
  "Esiste già una richiesta aperta identica con queste correzioni": "An identical open request with these corrections already exists",
  "Episodi non disponibili per questa sorgente": "Episodes not available for this source",
  "Domain cannot be empty": "Domain cannot be empty",
  "Destinazione non valida": "Invalid destination",
  "Destinazione non in una libreria configurata": "Destination is not in a configured library",
  "Catalogo sorgente non disponibile": "Source catalogue not available",
  "Backup non valido": "Invalid backup",
  "Archivio sorgente non disponibile": "Source archive not available",
};
function localizeServerDetail(message) {
  if (window.scLanguage?.current?.() !== 'en') return message;
  return SERVER_DETAIL_EN[message] || message;
}

class ApiError extends Error {
  constructor(status, message, data) {
    super(localizeServerDetail(message) || `HTTP ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

// FastAPI answers a validation failure with an *array* of error objects, so
// the `data.detail || 'Errore'` idiom renders "[object Object]".
function _detailText(data) {
  const detail = data && data.detail;
  if (!detail) return '';
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map(e => (e && (e.msg || e.message)) || '').filter(Boolean).join('; ');
  }
  return String(detail);
}

const api = {
  // Only null and undefined are dropped. An empty string is a value the
  // caller chose, and removing it turns a supplied-but-empty *required*
  // parameter into a missing one - which is how the episode list started
  // answering "field required" whenever the site version was not yet known.
  url(path, params) {
    if (!params) return path;
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) q.append(k, v);
    }
    const s = q.toString();
    return s ? `${path}?${s}` : path;
  },

  // `signal` is here because the search and the start page both abandon a
  // call in flight when the query changes under them. Without it those two
  // would have had to stay on raw fetch, which is how a second way of calling
  // the API survives a migration meant to end it.
  // `onHeaders` receives the response headers before the body is parsed: the
  // start page and the search read X-Cache / X-Cache-Updated / X-Stale from it
  // to say how old a cached answer is, without changing the body's shape.
  async request(method, path, { body, params, signal, headers, raw = false, onHeaders } = {}) {
    const opts = { method, headers: { ...headers } };
    if (signal) opts.signal = signal;
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    const res = await fetch(api.url(path, params), opts);
    if (raw) return res;
    if (onHeaders && res.ok) {
      try { onHeaders(res.headers); } catch { /* informational only */ }
    }

    // 204, and any other empty body: there is nothing to parse, and safeJson
    // would throw on the empty string.
    const text = await res.text();
    let data = null;
    if (text) {
      try { data = JSON.parse(text); }
      catch {
        if (res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 120)}`);
        throw new ApiError(res.status, text.slice(0, 120), null);
      }
    }
    if (!res.ok) {
      const detail = _detailText(data) || text;
      if (!path.startsWith('/api/softether/') &&
          (res.status === 403 || /(?:403|1006|1007|1106)/.test(detail))) {
        window.dispatchEvent(new CustomEvent('softether:block-detected', {
          detail: { status: res.status, message: detail },
        }));
      }
      throw new ApiError(res.status, detail, data);
    }
    return data;
  },

  get(path, params, opts) { return api.request('GET', path, { params, ...opts }); },
  post(path, body)    { return api.request('POST', path, { body }); },
  put(path, body)     { return api.request('PUT', path, { body }); },
  patch(path, body)   { return api.request('PATCH', path, { body }); },
  del(path, body)     { return api.request('DELETE', path, { body }); },
};

const softetherApi = {
  status: () => api.get('/api/softether/status'),
  vpngate: () => api.get('/api/softether/vpngate'),
  publicIp: () => api.get('/api/softether/public-ip'),
  vpngateProfiles: () => api.get('/api/softether/vpngate/profiles'),
  createVpnGateProfile: (body, token) => api.request('POST', '/api/softether/vpngate/profile', {
    body, headers: { 'X-SoftEther-Token': token },
  }),
  deleteVpnGateProfile: (body, token) => api.request('POST', '/api/softether/vpngate/profile/delete', {
    body, headers: { 'X-SoftEther-Token': token },
  }),
  connectVpnGateProfile: (body, token) => api.request('POST', '/api/softether/vpngate/profile/connect', {
    body, headers: { 'X-SoftEther-Token': token },
  }),
  disconnectVpnGateProfile: (body, token) => api.request('POST', '/api/softether/vpngate/profile/disconnect', {
    body, headers: { 'X-SoftEther-Token': token },
  }),
  updates: () => api.get('/api/softether/updates'),
  install: token => api.request('POST', '/api/softether/install', { headers: { 'X-SoftEther-Token': token } }),
  installStatus: job => api.get('/api/softether/install-status', { job }),
  cancelInstall: job => api.request('POST', `/api/softether/install-cancel?job=${encodeURIComponent(job)}`),
  downloadUpdate: token => api.request('POST', '/api/softether/download-update', { headers: { 'X-SoftEther-Token': token } }),
  openManager: token => api.request('POST', '/api/softether/open-manager', {
    headers: { 'X-SoftEther-Token': token },
  }),
  closeManager: token => api.request('POST', '/api/softether/close-manager', {
    headers: { 'X-SoftEther-Token': token },
  }),
  refreshImages: () => api.request('POST', '/api/image/refresh'),
  hideManager: token => api.request('POST', '/api/softether/hide-manager', {
    headers: { 'X-SoftEther-Token': token },
  }),
};


// The message to show when a call fails.
//
// The hand-rolled call sites made a distinction worth keeping: a non-ok
// response showed the server's own detail, while the surrounding catch showed
// "Errore di rete". Once api.* throws for both, a single catch would collapse
// them and start blaming the network for a 403. So: an ApiError carries the
// server's words, anything else really is the connection.
function errText(error, fallback = window.t('common.error')) {
  if (error instanceof ApiError) return error.message || fallback;
  return window.t('dynamic.ui61');
}
