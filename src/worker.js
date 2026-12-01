import { checkProblem, runSimulation, truthTable } from './engine/index.js';
import { byId } from './data/index.js';

const plainVal = (v) => (v ? { w: v.w, v: v.v, x: v.x, s: v.s } : v);
const plainWave = (wave) => wave.map(([t, v]) => [t, plainVal(v)]);

self.onmessage = (e) => {
  const { id, kind, payload } = e.data;
  try {
    let result;
    if (kind === 'check') {
      const p = byId.get(payload.problemId);
      result = checkProblem(p, payload.code, { mode: payload.mode });
      if (result.wave) result.wave.trace = result.wave.trace.map((t) => ({ ...t, wave: plainWave(t.wave) }));
    } else if (kind === 'preview') {
      const p = byId.get(payload.problemId);
      result = checkProblem(p, p.solution, { mode: 'run' });
      if (result.wave) result.wave.trace = result.wave.trace.filter((t) => t.kind !== 'dut').map((t) => ({ ...t, label: t.kind === 'ref' ? t.name : t.label, wave: plainWave(t.wave) }));
      result.tt = (() => {
        const tt = truthTable(p);
        if (!tt) return null;
        return { ins: tt.ins, outs: tt.outs, rows: tt.rows.map((r) => ({ ins: r.ins.map(plainVal), outs: r.outs.map(plainVal) })) };
      })();
    } else if (kind === 'sim') {
      const r = runSimulation(payload.code, { maxTime: payload.maxTime });
      result = { ...r, tree: undefined, signals: (r.signals || []).map((s) => ({ name: s.name, scope: s.scope, w: s.w, wave: plainWave(s.wave) })) };
    }
    self.postMessage({ id, ok: true, result });
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message || err) });
  }
};
