// Runs simulations in a Web Worker with a watchdog timeout.
let worker = null;
let seq = 0;
const pending = new Map();

function spawn() {
  worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const { id, ok, result, error } = e.data;
    const p = pending.get(id);
    if (!p) return;
    pending.delete(id);
    clearTimeout(p.timer);
    ok ? p.resolve(result) : p.reject(new Error(error));
  };
  worker.onerror = (e) => {
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error(e.message || 'Worker error')); }
    pending.clear();
  };
}

export function call(kind, payload, timeoutMs = 12000) {
  if (!worker) spawn();
  const id = ++seq;
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      worker.terminate();
      worker = null;
      for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error('cancelled')); }
      pending.clear();
      reject(new Error(`Simulation timed out after ${timeoutMs / 1000}s — check for infinite loops or a missing $finish.`));
    }, timeoutMs);
    pending.set(id, { resolve, reject, timer });
    worker.postMessage({ id, kind, payload });
  });
}

export const warm = () => { if (!worker) spawn(); };
