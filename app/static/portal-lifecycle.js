(() => {
  const token = document.currentScript?.dataset.token;
  if (!token) return;
  const newId = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`;
  let clientId = newId();
  let closed = false;
  let timer;
  // The server closes the app about 30 s after the last heartbeat of a
  // visible tab (longer for a hidden one, whose timers the browser throttles):
  // the beacon on pagehide is only the fast path, this interval is the rule.
  const INTERVAL_MS = 10000;
  const heartbeat = () => {
    if (closed) return;
    const visible = document.visibilityState !== 'hidden';
    return fetch('/api/portal/heartbeat', {
      method:'POST', headers:{'Content-Type':'application/json','X-Portal-Token':token},
      body:JSON.stringify({client_id:clientId,visible}), keepalive:true,
    }).catch(() => {});
  };
  window.addEventListener('pagehide', () => {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    const body = JSON.stringify({client_id:clientId,token});
    if (!navigator.sendBeacon('/api/portal/close',body)) {
      fetch('/api/portal/close',{method:'POST',body,keepalive:true}).catch(() => {});
    }
  });
  window.addEventListener('pageshow', () => {
    if (closed) {
      clientId = newId(); // A restored BFCache document is a new lease.
      closed = false;
      timer = setInterval(heartbeat,INTERVAL_MS);
    }
    heartbeat();
  });
  // Visibility changes can happen repeatedly while switching windows and
  // used to create bursts of duplicate heartbeat requests.
  // Also when the tab is hidden: the server then allows the longer timeout.
  document.addEventListener('visibilitychange',heartbeat);
  heartbeat();
  timer = setInterval(heartbeat,INTERVAL_MS);
})();
