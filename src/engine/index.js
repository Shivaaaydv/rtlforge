import { parse } from './parser.js';
import { Simulator } from './sim.js';
import { VerilogError } from './lexer.js';
import { Val, resize, fromNum, maskOf } from './value.js';

export { VerilogError };

export function parseTagged(code, src) {
  try {
    const mods = parse(code);
    for (const m of mods) tag(m, src);
    return mods;
  } catch (e) {
    if (e instanceof VerilogError) e.src = src;
    throw e;
  }
}
function tag(m, src) {
  m.src = src;
  for (const it of m.items) it.src = src;
}

function errInfo(e) {
  if (e instanceof VerilogError) return { msg: e.message, line: e.line, src: e.src || 'user' };
  console.error(e);
  return { msg: 'Internal simulator error: ' + e.message, line: 0, src: 'internal' };
}

function guessTop(mods) {
  const used = new Set();
  const walk = (items) => {
    for (const it of items) {
      if (it.t === 'inst') used.add(it.mod);
      if (it.t === 'genfor') walk(it.body.items);
      if (it.t === 'genif') { walk(it.th.items); if (it.el) walk(it.el.items); }
    }
  };
  for (const m of mods) walk(m.items);
  const roots = mods.filter((m) => !used.has(m.name));
  if (!roots.length) return mods[mods.length - 1]?.name;
  const tb = roots.find((m) => /(^tb|tb$|test|bench)/i.test(m.name));
  return (tb || roots[roots.length - 1]).name;
}

/** Free-form simulation used by the playground. */
export function runSimulation(code, opts = {}) {
  const t0 = performance.now();
  let sim;
  try {
    const mods = parseTagged(code, 'user');
    if (!mods.length) return { ok: false, errors: [{ msg: 'No module found. Start with: module my_module(...); ... endmodule', line: 1, src: 'user' }], warnings: [], output: [] };
    const top = opts.top || guessTop(mods);
    sim = new Simulator(mods, { seed: opts.seed ?? 7 });
    sim.elaborate(top);
    sim.run(opts.maxTime ?? 100000);
    return {
      ok: true, top, errors: [], warnings: sim.warnings, output: sim.out, time: sim.time,
      stopReason: sim.stopReason, signals: collectSignals(sim), tree: sim.scopeTree, ms: performance.now() - t0,
    };
  } catch (e) {
    return { ok: false, errors: [errInfo(e)], warnings: sim?.warnings ?? [], output: sim?.out ?? [], signals: sim ? collectSignals(sim) : [], time: sim?.time ?? 0 };
  }
}

function collectSignals(sim) {
  const seen = new Set();
  const out = [];
  const walk = (node, path) => {
    for (const [name, r] of node.scope.names) {
      if (r.k !== 'sig' || !r.sig.rec) continue;
      out.push({ name: path + name, scope: path, w: r.sig.w, wave: r.sig.wave, sig: r.sig });
      seen.add(r.sig);
    }
    for (const [cname, child] of node.scope.children) {
      if (!node.kids.some((k) => k.scope === child)) {
        // generate scopes
        for (const [name, r] of child.names) {
          if (r.k !== 'sig' || !r.sig.rec || seen.has(r.sig)) continue;
          out.push({ name: path + cname + '.' + name, scope: path + cname + '.', w: r.sig.w, wave: r.sig.wave, sig: r.sig });
          seen.add(r.sig);
        }
      }
    }
    for (const k of node.kids) walk(k, path + k.name + '.');
  };
  if (sim.scopeTree) walk(sim.scopeTree, '');
  return out;
}

// ---------------- problem checker ----------------
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function randBits(rng, w) {
  let v = 0n;
  for (let i = 0; i < w; i += 30) v = (v << 30n) | BigInt(Math.floor(rng() * 2 ** 30));
  return v & maskOf(w);
}

function renameRef(mods) {
  const names = new Set(mods.map((m) => m.name));
  const ren = (n) => (names.has(n) ? '__ref_' + n : n);
  const walk = (items) => {
    for (const it of items) {
      if (it.t === 'inst') it.mod = ren(it.mod);
      if (it.t === 'genfor') walk(it.body.items);
      if (it.t === 'genif') { walk(it.th.items); if (it.el) walk(it.el.items); }
    }
  };
  for (const m of mods) { m.name = ren(m.name); walk(m.items); }
  return mods;
}

/**
 * Build a stimulus schedule: list of steps, each { inputs: Map name->BigInt }.
 * spec.test: { type: 'comb'|'seq', vectors?, cycles?, inputs?: {name: {p?, hold?, values?}}, reset?: {name, active, cycles, prob}, script?: (i, rng, prev) => obj }
 */
function buildSteps(problem, count, seed) {
  const rng = mulberry32(seed);
  const t = problem.test || {};
  const ins = problem.ports.filter((p) => p.dir === 'input' && p.name !== t.clock);
  const steps = [];
  if (t.type !== 'seq') {
    const totalBits = ins.reduce((s, p) => s + p.w, 0);
    if (t.vectors) {
      for (const v of t.vectors) steps.push(new Map(Object.entries(v).map(([k, x]) => [k, BigInt(x)])));
    } else if (totalBits <= 12 && !t.random) {
      const n = 1 << totalBits;
      // gray-ish ordering to show nice waveforms; still exhaustive
      for (let i = 0; i < n; i++) {
        const m = new Map();
        let sh = 0;
        for (let k = ins.length - 1; k >= 0; k--) { m.set(ins[k].name, (BigInt(i) >> BigInt(sh)) & maskOf(ins[k].w)); sh += ins[k].w; }
        steps.push(m);
      }
    } else {
      if (!t.inputs) for (const c of [0n, -1n]) steps.push(new Map(ins.map((p) => [p.name, c & maskOf(p.w)])));
      for (let i = 0; i < count; i++) {
        const m = new Map();
        for (const p of ins) {
          const cfg = t.inputs?.[p.name];
          if (cfg?.values) m.set(p.name, BigInt(cfg.values[Math.floor(rng() * cfg.values.length)]));
          else if (cfg?.max !== undefined) m.set(p.name, BigInt(Math.floor(rng() * (cfg.max + 1))));
          else m.set(p.name, randBits(rng, p.w));
        }
        steps.push(m);
      }
    }
    return steps;
  }
  // sequential
  const cycles = t.cycles ?? count;
  const rst = t.reset;
  let prev = new Map(ins.map((p) => [p.name, 0n]));
  for (let i = 0; i < cycles; i++) {
    const m = new Map(prev);
    if (t.script) {
      const r = t.script(i, rng, prev);
      for (const [k, v] of Object.entries(r)) m.set(k, BigInt(v));
    } else {
      for (const p of ins) {
        if (rst && p.name === rst.name) continue;
        const cfg = t.inputs?.[p.name] || {};
        const hold = cfg.hold ?? 1;
        if (i > 0 && hold > 1 && rng() > 1 / hold) continue;
        if (cfg.p !== undefined && p.w === 1) m.set(p.name, rng() < cfg.p ? 1n : 0n);
        else if (cfg.values) m.set(p.name, BigInt(cfg.values[Math.floor(rng() * cfg.values.length)]));
        else if (cfg.max !== undefined) m.set(p.name, BigInt(Math.floor(rng() * (cfg.max + 1))));
        else m.set(p.name, randBits(rng, p.w));
      }
    }
    if (rst && !(t.script && t.scriptDrivesReset)) {
      const on = BigInt(rst.active ?? 1), off = on ? 0n : 1n;
      const startCycles = rst.cycles ?? 2;
      let asserted = i < startCycles;
      if (!asserted && rst.prob) asserted = rng() < rst.prob;
      m.set(rst.name, asserted ? on : off);
    }
    steps.push(m);
    prev = m;
  }
  return steps;
}

/**
 * Run user code against the problem's reference.
 * opts: { mode: 'run' | 'submit', seed }
 */
export function checkProblem(problem, userCode, opts = {}) {
  const t0 = performance.now();
  const mode = opts.mode || 'submit';
  const test = problem.test || {};
  const isSeq = test.type === 'seq';
  const clock = test.clock || 'clk';
  let userMods;
  try {
    userMods = parseTagged(userCode, 'user');
  } catch (e) {
    return { status: 'compile', errors: [errInfo(e)], warnings: [] };
  }
  const topName = problem.top || 'top_module';
  const um = userMods.find((m) => m.name === topName);
  if (!um) return { status: 'compile', errors: [{ msg: `Your code must define 'module ${topName}' (found: ${userMods.map((m) => m.name).join(', ') || 'none'})`, line: 1, src: 'user' }], warnings: [] };
  for (const p of problem.ports) {
    if (!um.ports.includes(p.name)) return { status: 'compile', errors: [{ msg: `Module ${topName} is missing port '${p.name}' (${p.dir}${p.w > 1 ? ` [${p.w - 1}:0]` : ''})`, line: um.line, src: 'user' }], warnings: [] };
  }
  for (const p of um.ports) {
    if (!problem.ports.some((q) => q.name === p)) return { status: 'compile', errors: [{ msg: `Unexpected port '${p}' — the expected ports are: ${problem.ports.map((q) => q.name).join(', ')}`, line: um.line, src: 'user' }], warnings: [] };
  }
  let refMods;
  try { refMods = renameRef(parseTagged(problem.solution, 'ref')); } catch (e) { return { status: 'compile', errors: [{ ...errInfo(e), msg: 'Reference error: ' + e.message }], warnings: [] }; }

  // harness module
  const decl = (p, k, suffix = '') => `${k} ${p.w > 1 ? `[${p.w - 1}:0] ` : ''}${p.name}${suffix};`;
  const outs = problem.ports.filter((p) => p.dir === 'output');
  const ins = problem.ports.filter((p) => p.dir === 'input');
  let h = 'module __harness;\n';
  for (const p of ins) h += decl(p, 'reg') + '\n';
  for (const p of outs) h += decl(p, 'wire', '__ref') + '\n' + decl(p, 'wire', '__dut') + '\n';
  const conn = (sfx) => problem.ports.map((p) => `.${p.name}(${p.name}${p.dir === 'output' ? sfx : ''})`).join(', ');
  h += `__ref_${topName} ref_i(${conn('__ref')});\n`;
  h += `${topName} dut(${conn('__dut')});\n`;
  h += 'endmodule\n';
  const harness = parseTagged(h, 'harness');

  const sim = new Simulator([...userMods, ...refMods, ...harness], { seed: opts.seed ?? 1, maxSteps: 3_000_000 });
  try {
    sim.elaborate('__harness');
  } catch (e) {
    return { status: 'compile', errors: [errInfo(e)], warnings: sim.warnings.filter((w) => w.src === 'user') };
  }
  // width checks
  const dutScope = sim.scopeTree.scope.children.get('dut');
  for (const p of problem.ports) {
    const r = dutScope.names.get(p.name);
    if (r && r.k === 'sig' && r.sig.w !== p.w) {
      return { status: 'compile', errors: [{ msg: `Port '${p.name}' should be ${p.w} bit${p.w > 1 ? 's' : ''} wide ([${p.w - 1}:0]) but you declared ${r.sig.w} bit${r.sig.w > 1 ? 's' : ''}`, line: um.line, src: 'user' }], warnings: [] };
    }
    if (r && r.k === 'sig' && dutScope.portDirs.get(p.name) !== p.dir) {
      return { status: 'compile', errors: [{ msg: `Port '${p.name}' should be an ${p.dir}`, line: um.line, src: 'user' }], warnings: [] };
    }
  }

  const H = (n) => sim.scopeTree.scope.names.get(n).sig;
  const inSigs = ins.map((p) => ({ p, sig: H(p.name) }));
  const outSigs = outs.map((p) => ({ p, ref: H(p.name + '__ref'), dut: H(p.name + '__dut') }));
  const seed = opts.seed ?? (problem.seed ?? 12345);
  const count = mode === 'run' ? (isSeq ? 40 : 24) : (isSeq ? 400 : 300);
  let steps = buildSteps(problem, count, seed);
  if (mode === 'run' && steps.length > count) steps = steps.slice(0, count);
  const PERIOD = 10;
  const samples = [];
  let mismatches = 0, firstMismatch = null;
  const perOut = Object.fromEntries(outs.map((p) => [p.name, 0]));
  const clkSig = isSeq ? H(clock) : null;

  const check = (i) => {
    let bad = false;
    const row = { i, t: sim.time, outs: {} };
    // before the first clock edge of the initial reset nothing is defined yet
    if (isSeq && test.reset && i === 0) { row.bad = false; samples.push(row); return; }
    for (const o of outSigs) {
      const r = o.ref.value, d = o.dut.value;
      const care = ~r.x & maskOf(r.w);
      const wrong = (((r.v ^ d.v) | d.x) & care) !== 0n;
      if (wrong) { bad = true; perOut[o.p.name]++; }
      row.outs[o.p.name] = wrong;
    }
    if (bad) { mismatches++; if (firstMismatch === null) firstMismatch = { step: i, time: sim.time }; }
    row.bad = bad;
    samples.push(row);
  };

  const self = sim;
  const driver = function* () {
    if (isSeq) self.setSig(clkSig, fromNum(1, 0));
    for (let i = 0; i < steps.length; i++) {
      for (const { p, sig } of inSigs) {
        if (isSeq && p.name === clock) continue;
        const v = steps[i].get(p.name);
        if (v !== undefined) self.setSig(sig, new Val(p.w, v));
      }
      if (isSeq) {
        yield { d: PERIOD / 2 - 1 };
        check(i);
        yield { d: 1 };
        self.setSig(clkSig, fromNum(1, 1));
        yield { d: PERIOD / 2 };
        self.setSig(clkSig, fromNum(1, 0));
      } else {
        yield { d: PERIOD / 2 };
        check(i);
        yield { d: PERIOD / 2 };
      }
    }
  };
  sim.addProc('__driver', driver);
  let runErr = null;
  try {
    sim.run(steps.length * PERIOD + 10);
  } catch (e) {
    runErr = errInfo(e);
  }
  const total = samples.length;
  const res = {
    status: runErr ? 'runtime' : mismatches === 0 && total === steps.length ? 'pass' : 'fail',
    errors: runErr ? [runErr] : [],
    warnings: sim.warnings.filter((w) => w.src === 'user'),
    total, mismatches, perOut, firstMismatch,
    output: sim.out.filter((o) => true).slice(0, 200),
    ms: performance.now() - t0,
    mode,
  };
  // waveform window
  const winStart = firstMismatch ? Math.max(0, firstMismatch.step - 6) : 0;
  const winLen = isSeq ? 28 : 24;
  const t1 = winStart * PERIOD, t2 = Math.min(total, winStart + winLen) * PERIOD;
  const trace = [];
  if (isSeq) trace.push({ name: clock, w: 1, wave: clkSig.wave, kind: 'clk' });
  for (const { p, sig } of inSigs) if (!(isSeq && p.name === clock)) trace.push({ name: p.name, w: p.w, wave: sig.wave, kind: 'in' });
  for (const o of outSigs) {
    trace.push({ name: o.p.name, w: o.p.w, wave: o.ref.wave, kind: 'ref', label: o.p.name + ' (expected)' });
    trace.push({ name: o.p.name, w: o.p.w, wave: o.dut.wave, kind: 'dut', label: o.p.name + ' (yours)' });
  }
  res.wave = { t1, t2, trace, samples: samples.filter((s) => s.t >= t1 && s.t <= t2), period: PERIOD, seq: isSeq };
  return res;
}

/** Simulate the reference alone to produce an "expected behaviour" waveform + truth table. */
export function referencePreview(problem, opts = {}) {
  const fake = { ...problem };
  const r = checkProblem(fake, problem.solution, { mode: 'run', seed: opts.seed });
  return r;
}

export function truthTable(problem) {
  const test = problem.test || {};
  if (test.type === 'seq') return null;
  const ins = problem.ports.filter((p) => p.dir === 'input');
  const outs = problem.ports.filter((p) => p.dir === 'output');
  const bits = ins.reduce((s, p) => s + p.w, 0);
  if (bits > 5 || bits === 0) return null;
  const refMods = renameRef(parseTagged(problem.solution, 'ref'));
  const decl = (p, k) => `${k} ${p.w > 1 ? `[${p.w - 1}:0] ` : ''}${p.name};`;
  let h = 'module __tt;\n' + ins.map((p) => decl(p, 'reg')).join('\n') + '\n' + outs.map((p) => decl(p, 'wire')).join('\n') + '\n';
  h += `__ref_${problem.top || 'top_module'} r(${problem.ports.map((p) => `.${p.name}(${p.name})`).join(', ')});\nendmodule\n`;
  const sim = new Simulator([...refMods, ...parseTagged(h, 'harness')]);
  sim.elaborate('__tt');
  const S = (n) => sim.scopeTree.scope.names.get(n).sig;
  const rows = [];
  const n = 1 << bits;
  const self = sim;
  sim.addProc('tt', function* () {
    for (let i = 0; i < n; i++) {
      let sh = 0;
      const row = { ins: [], outs: [] };
      for (let k = ins.length - 1; k >= 0; k--) {
        const v = (BigInt(i) >> BigInt(sh)) & maskOf(ins[k].w);
        self.setSig(S(ins[k].name), new Val(ins[k].w, v));
        sh += ins[k].w;
      }
      yield { d: 1 };
      row.ins = ins.map((p) => S(p.name).value);
      row.outs = outs.map((p) => S(p.name).value);
      rows.push(row);
    }
  });
  sim.run(n + 5);
  return { ins, outs, rows };
}
