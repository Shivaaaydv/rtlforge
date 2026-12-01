import { VerilogError } from './lexer.js';
import * as V from './value.js';
const { Val, maskOf, resize, truth, bit, allX, allZ } = V;

class Finish extends Error {}

const ZERO1 = new Val(1, 0n);

export class Signal {
  constructor(name, w, msb, lsb, signed, kind, arr) {
    this.name = name;
    this.w = w;
    this.msb = msb;
    this.lsb = lsb;
    this.s = signed;
    this.kind = kind; // wire | reg | integer | logic
    this.arr = arr; // null | {lo, hi, len}
    this.local = false;
    this.rec = !arr;
    const init = kind === 'wire' ? allZ(w) : allX(w);
    if (arr) this.words = new Array(arr.len).fill(init);
    else this.value = signed ? new Val(w, init.v, init.x, true) : init;
    this.waiters = new Set(); // dynamic waiters
    this.combs = []; // static procs
    this.wave = [];
  }
  bitOffset(i) {
    return this.msb >= this.lsb ? i - this.lsb : this.lsb - i;
  }
}

class Scope {
  constructor(prefix, parent, mod) {
    this.prefix = prefix; // e.g. "tb.dut."
    this.parent = parent;
    this.mod = mod || this;
    this.names = new Map();
    this.children = new Map();
    if (!parent) { this.funcs = new Map(); this.tasks = new Map(); }
  }
  lookup(name) {
    for (let s = this; s; s = s.parent) {
      const r = s.names.get(name);
      if (r) return r;
    }
    if (name.includes('.')) {
      const parts = name.split('.');
      let sc = this;
      for (let i = 0; i < parts.length - 1; i++) {
        let found = null;
        for (let s = sc; s && !found; s = s.parent) found = s.children.get(parts[i]) || (s.mod.children.get(parts[i]));
        if (!found) return null;
        sc = found;
      }
      return sc.names.get(parts[parts.length - 1]) || null;
    }
    return null;
  }
}

const isConstNode = (n) => n.t === 'num';

export class Simulator {
  constructor(modules, opts = {}) {
    this.mods = new Map();
    for (const m of modules) {
      if (this.mods.has(m.name)) throw new VerilogError(`Module '${m.name}' is defined more than once`, m.line, 1);
      this.mods.set(m.name, m);
    }
    this.time = 0;
    this.active = [];
    this.inactive = [];
    this.nba = [];
    this.timed = []; // binary heap of [t, seq, proc]
    this.seq = 0;
    this.procs = [];
    this.out = [];
    this.monitors = [];
    this.strobes = [];
    this.signals = [];
    this.warnings = [];
    this.finished = false;
    this.steps = 0;
    this.maxSteps = opts.maxSteps ?? 5_000_000;
    this.maxOut = opts.maxOut ?? 2000;
    this.maxWave = opts.maxWave ?? 400_000;
    this.waveCount = 0;
    this.seed = opts.seed ?? 1;
    this.curReads = null;
    this.curWrites = null;
    this.instCount = 0;
    this.scopeTree = null;
  }

  err(msg, node) {
    return new VerilogError(msg, node?.line ?? 0, 1, 'error', node?.src ?? this._src);
  }
  warn(msg, node) {
    if (this.warnings.length < 50) this.warnings.push({ msg, line: node?.line ?? 0, src: this._src });
  }

  // ================= elaboration =================
  elaborate(topName) {
    const mod = this.mods.get(topName);
    if (!mod) throw new VerilogError(`Top module '${topName}' not found`, 1, 1);
    const scope = new Scope(topName + '.', null, null);
    this.scopeTree = { name: topName, scope, kids: [] };
    this.elabModule(mod, scope, new Map(), new Map(), this.scopeTree);
    return scope;
  }

  elabModule(mod, scope, paramOverrides, bindings, tree) {
    if (++this.instCount > 5000) throw this.err('Too many module instances (recursive instantiation?)', mod);
    const prevSrc = this._src;
    this._src = mod.src;
    scope.modName = mod.name;
    scope.bindings = bindings;
    scope.portDirs = new Map();
    scope.tree = tree;
    this.elabItems(mod.items, scope, paramOverrides, mod);
    // ports declared in list but never declared with direction
    for (const p of mod.ports) {
      if (!scope.portDirs.has(p)) throw this.err(`Port '${p}' of module '${mod.name}' has no input/output declaration`, mod);
    }
    this._src = prevSrc;
  }

  elabItems(items, scope, paramOverrides, mod) {
    // pass 1: params, declarations, functions
    for (const it of items) {
      it.src = it.src ?? this._src;
      if (it.t === 'param') this.elabParam(it, scope, paramOverrides);
      else if (it.t === 'decl') this.elabDecl(it, scope);
      else if (it.t === 'func') scope.mod.funcs.set(it.name, { def: it, scope: scope, compiled: null });
      else if (it.t === 'task') scope.mod.tasks.set(it.name, { def: it, scope: scope, compiled: null });
    }
    // pass 2
    for (const it of items) {
      switch (it.t) {
        case 'cassign': this.elabCassign(it, scope); break;
        case 'always': this.elabAlways(it, scope); break;
        case 'initial': this.elabInitial(it, scope); break;
        case 'inst': this.elabInst(it, scope); break;
        case 'gate': this.elabGate(it, scope); break;
        case 'genfor': this.elabGenFor(it, scope); break;
        case 'genif': this.elabGenIf(it, scope); break;
        default: break;
      }
    }
  }

  constVal(node, scope, what = 'expression') {
    const reads = new Set();
    const prev = this.curReads;
    this.curReads = reads;
    let c;
    try { c = this.cx(node, scope); } finally { this.curReads = prev; }
    if (reads.size) throw this.err(`${what} must be a constant (it reads signal '${[...reads][0].name}')`, node);
    return c.ev(c.w, c.s)();
  }
  constInt(node, scope, what) {
    const v = this.constVal(node, scope, what);
    if (v.x) throw this.err(`${what} evaluates to x/z`, node);
    return Number(v.s ? V.toSignedBig(v.v, v.w) : v.v);
  }

  elabParam(it, scope, overrides) {
    for (const p of it.items) {
      let val;
      if (!it.local && overrides.has(p.name)) val = overrides.get(p.name);
      else val = this.constVal(p.value, scope, `Parameter '${p.name}'`);
      if (it.range) {
        const msb = this.constInt(it.range.msb, scope, 'Range'), lsb = this.constInt(it.range.lsb, scope, 'Range');
        val = resize(val, Math.abs(msb - lsb) + 1, val.s);
        val = new Val(val.w, val.v, val.x, false);
      }
      scope.names.set(p.name, { k: 'param', val });
    }
  }

  elabDecl(it, scope) {
    if (it.kind === 'genvar') {
      for (const n of it.names) scope.names.set(n.name, { k: 'genvar', val: null });
      return;
    }
    let w = 1, msb = 0, lsb = 0, signed = it.signed;
    let kind = it.kind;
    if (kind === 'integer') { w = 32; msb = 31; signed = true; kind = 'reg'; }
    if (kind === 'real') { w = 64; msb = 63; signed = true; kind = 'reg'; }
    if (it.range) {
      msb = this.constInt(it.range.msb, scope, 'Range bound');
      lsb = this.constInt(it.range.lsb, scope, 'Range bound');
      w = Math.abs(msb - lsb) + 1;
    }
    if (w > 4096) throw this.err('Vectors wider than 4096 bits are not supported', it);
    for (const n of it.names) {
      const existing = scope.names.get(n.name);
      if (it.dir) scope.portDirs.set(n.name, it.dir);
      if (existing && existing.k === 'sig') {
        const s = existing.sig;
        // merging non-ANSI port declaration with net/reg declaration
        if (it.kind === 'reg' || it.kind === 'integer' || it.kind === 'logic') {
          s.kind = it.kind === 'integer' ? 'reg' : it.kind;
          if (s.value && s.value.x === maskOf(s.w) && s.value.v === maskOf(s.w)) s.value = allX(s.w);
        }
        if (it.range && s.w !== w) {
          if (scope.aliased) scope.aliased.delete(n.name);
          const ns = this.newSig(scope, n.name, w, msb, lsb, signed || s.s, s.kind, null);
          scope.names.set(n.name, { k: 'sig', sig: ns, dir: existing.dir || it.dir });
        } else if (it.dir) existing.dir = it.dir;
        if (signed && !s.s) s.s = true;
        continue;
      }
      if (existing && existing.k !== 'sig') throw this.err(`'${n.name}' is already declared`, n);
      let arr = null;
      if (n.arr && n.arr.length) {
        if (n.arr.length > 1) throw this.err('Multi-dimensional arrays are not supported', n);
        const a = this.constInt(n.arr[0].msb, scope, 'Array bound'), b = this.constInt(n.arr[0].lsb, scope, 'Array bound');
        const lo = Math.min(a, b), hi = Math.max(a, b);
        if (hi - lo + 1 > 65536) throw this.err('Memory too large (max 65536 words)', n);
        arr = { lo, hi, len: hi - lo + 1 };
      }
      const effKind = kind ?? (it.dir === 'output' || it.dir === 'input' || it.dir === 'inout' ? 'wire' : 'wire');
      // port aliasing with parent signal
      const bind = it.dir && scope.bindings ? scope.bindings.get(n.name) : null;
      let sig;
      if (bind && !arr && bind.w === w && !bind.arr) {
        sig = bind;
        scope.aliased = scope.aliased || new Set();
        scope.aliased.add(n.name);
        if (effKind !== 'wire' && sig.kind === 'wire') {
          sig.kind = effKind;
          if (sig.value.x === maskOf(sig.w) && sig.value.v === maskOf(sig.w)) sig.value = allX(sig.w);
        }
      } else {
        sig = this.newSig(scope, n.name, w, msb, lsb, signed, effKind, arr);
      }
      scope.names.set(n.name, { k: 'sig', sig, dir: it.dir });
      if (n.init) {
        if (effKind === 'wire') this.elabCassign({ t: 'cassign', lhs: { t: 'id', name: n.name, line: n.line }, rhs: n.init, line: n.line }, scope);
        else {
          const v = this.constVal(n.init, scope, 'Initial value');
          sig.value = new Val(sig.w, resize(v, sig.w, v.s).v, resize(v, sig.w, v.s).x, sig.s);
        }
      }
    }
  }

  newSig(scope, name, w, msb, lsb, signed, kind, arr) {
    const s = new Signal(scope.prefix + name, w, msb, lsb, signed, kind, arr);
    this.signals.push(s);
    return s;
  }

  implicitNet(name, scope, node) {
    this.warn(`'${name}' is not declared — created an implicit 1-bit wire`, node);
    const sig = this.newSig(scope.mod, name, 1, 0, 0, false, 'wire', null);
    scope.mod.names.set(name, { k: 'sig', sig });
    return sig;
  }

  elabCassign(it, scope) {
    const reads = new Set();
    this.curReads = reads;
    let lhs, rhs;
    try {
      lhs = this.clv(it.lhs, scope, true, 'assign');
      rhs = this.cx(it.rhs, scope);
    } finally { this.curReads = null; }
    const W = Math.max(lhs.w, rhs.w);
    const f = rhs.ev(W, rhs.s);
    const lw = lhs.w;
    const fn = () => { lhs.prepare()(resize(f(), lw, false)); };
    this.addComb(`assign@${it.line}`, fn, reads, true);
  }

  addComb(name, fn, reads, runAtStart) {
    const p = { name, comb: fn, queued: false, running: false, static: true };
    for (const s of reads) s.combs.push({ p, items: null });
    this.procs.push(p);
    if (runAtStart) { p.queued = true; this.active.push(p); }
    return p;
  }

  elabAlways(it, scope) {
    let s = it.s;
    const name = `always@${it.line}`;
    // static fast path: always @(...) <body without timing>
    if (s.t === 'event' && s.s && !this.hasTiming(s.s)) {
      const reads = new Set(), writes = new Set();
      this.curReads = reads; this.curWrites = writes;
      let body;
      try { body = this.cs(s.s, scope); } finally { this.curReads = null; this.curWrites = null; }
      const fn = body.sync ? body.fn : null;
      if (s.ev.star) {
        for (const w of writes) reads.delete(w);
        if (it.kind === 'always_ff') this.warn('always_ff should use an edge-triggered event list', it);
        this.addComb(name, fn, reads, true);
        return;
      }
      // event list
      const evReads = new Set();
      this.curReads = evReads;
      const items = [];
      try {
        for (const e of s.ev.list) {
          const c = this.cx(e.e, scope);
          items.push({ fn: c.ev(c.w, false), edge: e.edge, prev: null });
        }
      } finally { this.curReads = null; }
      const p = { name, comb: fn, queued: false, running: false, static: true, items };
      for (const item of items) item.prev = item.fn();
      for (const sig of evReads) sig.combs.push({ p, items });
      this.procs.push(p);
      return;
    }
    if (!this.hasTiming(s)) {
      throw this.err("This always block has no timing control (@ or #) — it would loop forever. Use 'always @(*)' or 'always @(posedge clk)'", it);
    }
    const body = this.cs(s, scope);
    const self = this;
    const gen = function* () {
      for (;;) {
        if (body.sync) body.fn(); else yield* body.gen();
        self.tick(it);
      }
    };
    this.addProc(name, gen);
  }

  elabInitial(it, scope) {
    const body = this.cs(it.s, scope);
    const gen = body.sync ? function* () { body.fn(); } : body.gen;
    this.addProc(`initial@${it.line}`, gen);
  }

  addProc(name, genFn) {
    const p = { name, it: null, genFn, waiting: null, done: false };
    this.procs.push(p);
    this.active.push(p);
    return p;
  }

  tick(node) {
    if (++this.steps > this.maxSteps) throw new VerilogError('Simulation step limit reached — possible infinite loop (a loop or always block without a delay/event?)', node?.line ?? 0, 1, 'error', node?.src);
  }

  hasTiming(s) {
    if (!s) return false;
    switch (s.t) {
      case 'delay': case 'event': case 'wait': return true;
      case 'blk': return s.stmts.some((x) => this.hasTiming(x));
      case 'if': return this.hasTiming(s.th) || this.hasTiming(s.el);
      case 'case': return s.items.some((i) => this.hasTiming(i.s));
      case 'for': case 'while': case 'repeat': case 'forever': return this.hasTiming(s.body);
      case 'assign': return !!s.delay;
      case 'taskcall': return true;
      default: return false;
    }
  }

  elabInst(it, scope) {
    const mod = this.mods.get(it.mod);
    if (!mod) {
      const known = [...this.mods.keys()].filter((k) => !k.startsWith('__')).join(', ');
      throw this.err(`Unknown module '${it.mod}'${known ? ` (defined modules: ${known})` : ''}`, it);
    }
    // parameter overrides
    const over = new Map();
    it.params.forEach((pa, i) => {
      const name = pa.name ?? mod.params[i];
      if (!name) throw this.err(`Module '${mod.name}' has no parameter #${i + 1}`, it);
      if (!mod.params.includes(name) && !mod.items.some((x) => x.t === 'param' && !x.local && x.items.some((q) => q.name === name)))
        throw this.err(`Module '${mod.name}' has no parameter '${name}'`, it);
      if (pa.e) over.set(name, this.constVal(pa.e, scope, `Parameter '${name}'`));
    });
    for (const inst of it.insts) {
      if (inst.arr) throw this.err('Arrays of instances are not supported — use a generate for loop', inst);
      // build connection map
      const conns = new Map();
      let positional = 0;
      for (const c of inst.conns) {
        if (c.star) {
          for (const p of mod.ports) if (!conns.has(p) && scope.lookup(p)) conns.set(p, { t: 'id', name: p, line: inst.line });
          continue;
        }
        if (c.name) {
          if (!mod.ports.includes(c.name)) throw this.err(`Module '${mod.name}' has no port named '${c.name}' (ports: ${mod.ports.join(', ')})`, inst);
          if (conns.has(c.name)) throw this.err(`Port '${c.name}' connected twice`, inst);
          conns.set(c.name, c.e);
        } else {
          if (positional >= mod.ports.length) throw this.err(`Too many port connections for '${mod.name}' (it has ${mod.ports.length} ports)`, inst);
          conns.set(mod.ports[positional++], c.e);
        }
      }
      // aliasing bindings: simple identifiers
      const bindings = new Map();
      for (const [pn, e] of conns) {
        if (e && e.t === 'id') {
          let r = scope.lookup(e.name);
          if (!r) { this.curReads = null; r = { k: 'sig', sig: this.implicitNet(e.name, scope, inst) }; }
          if (r.k === 'sig') bindings.set(pn, r.sig);
        }
      }
      const child = new Scope(scope.prefix + inst.name + '.', null, null);
      if (scope.children.has(inst.name) || scope.names.has(inst.name)) throw this.err(`Duplicate instance name '${inst.name}'`, inst);
      scope.children.set(inst.name, child);
      const tnode = { name: inst.name, mod: mod.name, scope: child, kids: [] };
      (scope.tree || scope.mod.tree).kids.push(tnode);
      this.elabModule(mod, child, over, bindings, tnode);
      // connect non-aliased ports
      for (const [pn, e] of conns) {
        if (!e) continue;
        if (child.aliased && child.aliased.has(pn)) continue;
        const pr = child.names.get(pn);
        const dir = child.portDirs.get(pn);
        if (!pr || pr.k !== 'sig') continue;
        const psig = pr.sig;
        if (dir === 'input') {
          const reads = new Set();
          this.curReads = reads;
          let c;
          try { c = this.cx(e, scope); } finally { this.curReads = null; }
          if (c.w !== psig.w) this.warn(`Port '${pn}' of '${inst.name}' is ${psig.w} bits but connected to a ${c.w}-bit expression`, inst);
          const f = c.ev(Math.max(c.w, psig.w), c.s);
          const w = psig.w;
          this.addComb(`port ${inst.name}.${pn}`, () => this.setSig(psig, resize(f(), w, false)), reads, true);
        } else {
          let lv;
          this.curReads = new Set();
          try { lv = this.clv(e, scope, true, 'port'); } catch (ex) {
            throw this.err(`Output port '${pn}' of '${inst.name}' must connect to a wire, not an expression`, inst);
          } finally { this.curReads = null; }
          if (lv.w !== psig.w) this.warn(`Port '${pn}' of '${inst.name}' is ${psig.w} bits but connected to a ${lv.w}-bit signal`, inst);
          const w = lv.w;
          this.addComb(`port ${inst.name}.${pn}`, () => lv.prepare()(resize(psig.value, w, false)), new Set([psig]), true);
        }
      }
      for (const p of mod.ports) {
        if (!conns.has(p) && child.portDirs.get(p) === 'input') this.warn(`Input port '${p}' of '${inst.name}' is not connected`, inst);
      }
    }
  }

  elabGate(it, scope) {
    const ops = { and: '&', or: '|', xor: '^', nand: '&', nor: '|', xnor: '^' };
    for (const g of it.insts) {
      if (g.args.length < 2) throw this.err(`Gate '${it.type}' needs at least 2 terminals`, it);
      if (it.type === 'not' || it.type === 'buf') {
        const inp = g.args[g.args.length - 1];
        for (const o of g.args.slice(0, -1)) {
          const rhs = it.type === 'not' ? { t: 'un', op: '~', a: inp, line: it.line } : inp;
          this.elabCassign({ t: 'cassign', lhs: o, rhs, line: it.line }, scope);
        }
      } else {
        const [o, ...ins] = g.args;
        let rhs = ins[0];
        for (const x of ins.slice(1)) rhs = { t: 'bin', op: ops[it.type], a: rhs, b: x, line: it.line };
        if (it.type.startsWith('n') || it.type === 'xnor') rhs = { t: 'un', op: '~', a: rhs, line: it.line };
        this.elabCassign({ t: 'cassign', lhs: o, rhs, line: it.line }, scope);
      }
    }
  }

  elabGenFor(it, scope) {
    const gv = it.init.lhs.name;
    const r = scope.lookup(gv);
    if (!r || r.k !== 'genvar') throw this.err(`Generate loop variable '${gv}' must be declared as genvar`, it);
    const label = it.body.label || `genblk${++this.instCount}`;
    const tmp = new Scope(scope.prefix, scope, scope.mod);
    let i = this.constInt(it.init.rhs, scope, 'genvar init');
    let guard = 0;
    for (;;) {
      tmp.names.set(gv, { k: 'param', val: V.fromNum(32, i, true) });
      if (truth(this.constVal(it.c, tmp, 'generate condition')) !== 1) break;
      if (++guard > 4096) throw this.err('Generate loop runs too many iterations', it);
      const sub = new Scope(`${scope.prefix}${label}[${i}].`, scope, scope.mod);
      sub.names.set(gv, { k: 'param', val: V.fromNum(32, i, true) });
      sub.portDirs = scope.mod.portDirs;
      sub.tree = scope.tree || scope.mod.tree;
      scope.mod.children.set(`${label}[${i}]`, sub);
      this.elabItems(it.body.items, sub, new Map(), scope.mod);
      i = this.constInt(it.step.rhs, tmp, 'genvar step');
    }
  }

  elabGenIf(it, scope) {
    const c = truth(this.constVal(it.c, scope, 'generate if condition')) === 1;
    const b = c ? it.th : it.el;
    if (!b) return;
    let sub = scope;
    if (b.label) {
      sub = new Scope(`${scope.prefix}${b.label}.`, scope, scope.mod);
      sub.portDirs = scope.mod.portDirs;
      sub.tree = scope.tree || scope.mod.tree;
      scope.mod.children.set(b.label, sub);
    }
    this.elabItems(b.items, sub, new Map(), scope.mod);
  }

  // ================= expression compiler =================
  // returns { w, s, ev(W, sgn) => () => Val }
  resolve(node, scope) {
    let r = scope.lookup(node.name);
    if (!r) throw this.err(`'${node.name}' is not declared`, node);
    if (r.k === 'genvar') {
      if (!r.val) throw this.err(`genvar '${node.name}' used outside a generate loop`, node);
      return { k: 'param', val: r.val };
    }
    return r;
  }

  readSig(sig) {
    if (this.curReads && !sig.local) this.curReads.add(sig);
  }

  cx(n, scope) {
    const self = this;
    switch (n.t) {
      case 'num': {
        const c = new Val(n.w, n.v, n.x, n.s);
        return { w: n.w, s: n.s, k: true, ev: (W, sg) => { const r = resize(c, W, sg); return () => r; } };
      }
      case 'real': {
        const c = V.fromNum(32, Math.round(n.value), true);
        return { w: 32, s: true, ev: (W, sg) => { const r = resize(c, W, sg); return () => r; }, real: n.value };
      }
      case 'str': {
        let v = 0n;
        for (const ch of n.value) v = (v << 8n) | BigInt(ch.charCodeAt(0) & 255);
        const w = Math.max(8, n.value.length * 8);
        const c = new Val(w, v);
        return { w, s: false, str: n.value, ev: (W) => { const r = resize(c, W, false); return () => r; } };
      }
      case 'id': {
        const r = this.resolve(n, scope);
        if (r.k === 'param') {
          const c = r.val;
          return { w: c.w, s: c.s, k: true, ev: (W, sg) => { const v = resize(c, W, sg); return () => v; } };
        }
        const sig = r.sig;
        if (sig.arr) throw this.err(`Memory '${n.name}' must be indexed, e.g. ${n.name}[0]`, n);
        this.readSig(sig);
        return {
          w: sig.w, s: sig.s, sig,
          ev: (W, sg) => (W === sig.w ? () => sig.value : () => resize(sig.value, W, sg)),
        };
      }
      case 'idx': return this.cxSelect(n, scope);
      case 'part': return this.cxSelect(n, scope);
      case 'ipart': return this.cxSelect(n, scope);
      case 'un': {
        const a = this.cx(n.a, scope);
        switch (n.op) {
          case '+': return a;
          case '-': return { w: a.w, s: a.s, ev: (W, sg) => { const f = a.ev(W, sg); return () => V.neg(f(), W); } };
          case '~': return { w: a.w, s: a.s, ev: (W, sg) => { const f = a.ev(W, sg); return () => V.bNot(f(), W); } };
          case '!': {
            const f = a.ev(a.w, a.s);
            return this.bitRes(() => { const t = truth(f()); return bit(t === -1 ? -1 : t ? 0 : 1); });
          }
          default: {
            const f = a.ev(a.w, a.s);
            const red = n.op.includes('&') ? V.redAnd : n.op.includes('|') ? V.redOr : V.redXor;
            const inv = n.op.startsWith('~') || n.op === '^~';
            return this.bitRes(inv ? () => V.bNot(red(f()), 1) : () => red(f()));
          }
        }
      }
      case 'bin': {
        const a = this.cx(n.a, scope), b = this.cx(n.b, scope);
        const op = n.op;
        if (['+', '-', '*', '/', '%', '&', '|', '^', '^~', '~^'].includes(op)) {
          const w = Math.max(a.w, b.w), s = a.s && b.s;
          const fns = { '+': V.add, '-': V.sub, '*': V.mul, '&': V.bAnd, '|': V.bOr, '^': V.bXor };
          return {
            w, s, ev: (W, sg) => {
              const fa = a.ev(W, sg), fb = b.ev(W, sg);
              if (op === '/') return () => V.div(fa(), fb(), W, sg);
              if (op === '%') return () => V.mod(fa(), fb(), W, sg);
              if (op === '^~' || op === '~^') return () => V.bNot(V.bXor(fa(), fb(), W), W);
              const f = fns[op];
              return () => f(fa(), fb(), W);
            },
          };
        }
        if (op === '**') {
          return { w: a.w, s: a.s && b.s, ev: (W, sg) => { const fa = a.ev(W, sg), fb = b.ev(b.w, b.s); return () => V.pow(fa(), fb(), W, sg); } };
        }
        if (['<<', '>>', '<<<', '>>>'].includes(op)) {
          return {
            w: a.w, s: a.s, ev: (W, sg) => {
              const fa = a.ev(W, sg), fb = b.ev(b.w, false);
              if (op === '<<' || op === '<<<') return () => V.shl(fa(), fb(), W);
              return () => V.shr(fa(), fb(), W, op === '>>>' && sg);
            },
          };
        }
        if (['==', '!=', '===', '!==', '<', '<=', '>', '>='].includes(op)) {
          const Wc = Math.max(a.w, b.w), sc = a.s && b.s;
          const fa = a.ev(Wc, sc), fb = b.ev(Wc, sc);
          let f;
          if (op === '==') f = () => V.cmpEq(fa(), fb());
          else if (op === '!=') f = () => V.bNot(V.cmpEq(fa(), fb()), 1);
          else if (op === '===') f = () => V.cmpCaseEq(fa(), fb());
          else if (op === '!==') f = () => V.bNot(V.cmpCaseEq(fa(), fb()), 1);
          else f = () => V.cmpRel(fa(), fb(), op, sc);
          return this.bitRes(f);
        }
        if (op === '&&' || op === '||') {
          const fa = a.ev(a.w, a.s), fb = b.ev(b.w, b.s);
          if (op === '&&') return this.bitRes(() => {
            const x = truth(fa()); if (x === 0) return bit(0);
            const y = truth(fb()); if (y === 0) return bit(0);
            return bit(x === 1 && y === 1 ? 1 : -1);
          });
          return this.bitRes(() => {
            const x = truth(fa()); if (x === 1) return bit(1);
            const y = truth(fb()); if (y === 1) return bit(1);
            return bit(x === 0 && y === 0 ? 0 : -1);
          });
        }
        throw this.err(`Unsupported operator '${op}'`, n);
      }
      case 'tern': {
        const c = this.cx(n.c, scope), a = this.cx(n.a, scope), b = this.cx(n.b, scope);
        const fc = c.ev(c.w, c.s);
        return {
          w: Math.max(a.w, b.w), s: a.s && b.s, ev: (W, sg) => {
            const fa = a.ev(W, sg), fb = b.ev(W, sg);
            return () => { const t = truth(fc()); return t === 1 ? fa() : t === 0 ? fb() : V.merge(fa(), fb(), W); };
          },
        };
      }
      case 'cat': case 'rep': {
        const parts = n.items.map((i) => this.cx(i, scope));
        let count = 1;
        if (n.t === 'rep') {
          count = this.constInt(n.count, scope, 'Replication count');
          if (count < 0 || count > 4096) throw this.err('Bad replication count', n);
        }
        const fns = parts.map((p) => ({ f: p.ev(p.w, p.s), w: p.w }));
        const unit = parts.reduce((s, p) => s + p.w, 0);
        const w = unit * count;
        const f = () => {
          let v = 0n, x = 0n;
          for (const p of fns) { const r = p.f(); v = (v << BigInt(p.w)) | r.v; x = (x << BigInt(p.w)) | r.x; }
          if (count !== 1) {
            let rv = 0n, rx = 0n;
            for (let i = 0; i < count; i++) { rv = (rv << BigInt(unit)) | v; rx = (rx << BigInt(unit)) | x; }
            v = rv; x = rx;
          }
          return new Val(w, v, x);
        };
        if (w === 0) return { w: 1, s: false, ev: () => () => ZERO1 };
        return { w, s: false, ev: (W) => (W === w ? f : () => resize(f(), W, false)) };
      }
      case 'call': return n.sys ? this.cxSysFunc(n, scope) : this.cxFunc(n, scope);
      default:
        throw this.err(`Unsupported expression`, n);
    }
  }

  bitRes(f) {
    return { w: 1, s: false, ev: (W) => (W === 1 ? f : () => resize(f(), W, false)) };
  }

  // base resolution for selects: returns {w, msb, lsb, s, get: () => Val} or memory word
  cxBase(n, scope) {
    if (n.t === 'id') {
      const r = this.resolve(n, scope);
      if (r.k === 'param') {
        const c = r.val;
        return { w: c.w, msb: c.w - 1, lsb: 0, get: () => c, isParam: true };
      }
      return { sig: r.sig };
    }
    if (n.t === 'idx' && n.base.t === 'id') {
      const r = this.resolve(n.base, scope);
      if (r.k === 'sig' && r.sig.arr) {
        const sig = r.sig;
        const ix = this.cx(n.index, scope);
        const fi = ix.ev(ix.w, ix.s);
        this.readSig(sig);
        const lo = sig.arr.lo, len = sig.arr.len;
        const xw = allX(sig.w);
        return {
          w: sig.w, msb: sig.msb, lsb: sig.lsb, s: sig.s,
          get: () => {
            const i = fi();
            if (i.x) return xw;
            const k = Number(ix.s ? V.toSignedBig(i.v, i.w) : i.v) - lo;
            return k >= 0 && k < len ? sig.words[k] : xw;
          },
        };
      }
    }
    const c = this.cx(n, scope);
    const f = c.ev(c.w, c.s);
    return { w: c.w, msb: c.w - 1, lsb: 0, get: f };
  }

  cxSelect(n, scope) {
    if (n.t === 'idx' && n.base.t === 'id') {
      const r = this.resolve(n.base, scope);
      if (r.k === 'sig' && r.sig.arr) {
        const b0 = this.cxBase(n, scope); // memory word read
        return { w: b0.w, s: b0.s, ev: (W, sg) => (W === b0.w ? b0.get : () => resize(b0.get(), W, sg)) };
      }
    }
    const base = this.cxBase(n.base, scope);
    let get, msb, lsb, w;
    if (base.sig) {
      const sig = base.sig;
      if (sig.arr) throw this.err(`Memory '${sig.name.split('.').pop()}' needs a word index`, n);
      this.readSig(sig);
      get = () => sig.value; msb = sig.msb; lsb = sig.lsb; w = sig.w;
    } else ({ get, msb, lsb, w } = base);
    const off = (i) => (msb >= lsb ? i - lsb : lsb - i);
    if (n.t === 'idx') {
      const ix = this.cx(n.index, scope);
      const fi = ix.ev(ix.w, ix.s);
      const X1 = new Val(1, 0n, 1n);
      if (ix.k) {
        const iv = fi();
        const o = off(Number(ix.s ? V.toSignedBig(iv.v, iv.w) : iv.v));
        if (iv.x || o < 0 || o >= w) return this.bitRes(() => X1);
        const ob = BigInt(o);
        return this.bitRes(() => { const v = get(); return new Val(1, (v.v >> ob) & 1n, (v.x >> ob) & 1n); });
      }
      return this.bitRes(() => {
        const i = fi();
        if (i.x) return X1;
        const o = off(Number(ix.s ? V.toSignedBig(i.v, i.w) : i.v));
        if (o < 0 || o >= w) return X1;
        const v = get(), ob = BigInt(o);
        return new Val(1, (v.v >> ob) & 1n, (v.x >> ob) & 1n);
      });
    }
    if (n.t === 'part') {
      const a = this.constInt(n.msb, scope, 'Part-select bound'), b = this.constInt(n.lsb, scope, 'Part-select bound');
      const oa = off(a), ob = off(b);
      if ((msb >= lsb) !== (a >= b) && a !== b) throw this.err(`Part-select [${a}:${b}] has reversed direction compared to the declaration [${msb}:${lsb}]`, n);
      const lo = Math.min(oa, ob), pw = Math.abs(a - b) + 1;
      if (lo < 0 || lo + pw > w) this.warn(`Part-select [${a}:${b}] is out of range for [${msb}:${lsb}]`, n);
      const f = () => extract(get(), lo, pw);
      return { w: pw, s: false, ev: (W) => (W === pw ? f : () => resize(f(), W, false)) };
    }
    // ipart
    const pw = this.constInt(n.width, scope, 'Indexed part-select width');
    const st = this.cx(n.start, scope);
    const fs = st.ev(st.w, st.s);
    const dir = n.dir;
    const XW = allX(pw);
    const f = () => {
      const s = fs();
      if (s.x) return XW;
      const i = Number(st.s ? V.toSignedBig(s.v, s.w) : s.v);
      const hiIdx = dir === '+' ? i + pw - 1 : i;
      const loIdx = dir === '+' ? i : i - pw + 1;
      const lo = Math.min(off(hiIdx), off(loIdx));
      return extract(get(), lo, pw);
    };
    return { w: pw, s: false, ev: (W) => (W === pw ? f : () => resize(f(), W, false)) };
  }

  cxSysFunc(n, scope) {
    const self = this;
    const name = n.name;
    const args = n.args.map((a) => this.cx(a, scope));
    switch (name) {
      case '$signed': case '$unsigned': {
        const a = args[0];
        if (!a) throw this.err(`${name} needs one argument`, n);
        const s = name === '$signed';
        return { w: a.w, s, ev: (W, sg) => { const f = a.ev(a.w, a.s); return () => { const v = f(); return resize(new Val(v.w, v.v, v.x, s), W, sg && s); }; } };
      }
      case '$time': case '$stime': case '$realtime':
        return { w: 64, s: false, ev: (W) => () => V.fromNum(W, this.time) };
      case '$random': case '$urandom': {
        const s = name === '$random';
        return { w: 32, s, ev: (W, sg) => () => resize(V.fromNum(32, this.rand(), s), W, sg) };
      }
      case '$urandom_range': {
        const fa = args[0].ev(32, false), fb = args[1] ? args[1].ev(32, false) : () => V.fromNum(32, 0);
        return { w: 32, s: false, ev: (W) => () => { const a = Number(fa().v), b = Number(fb().v); const lo = Math.min(a, b), hi = Math.max(a, b); return resize(V.fromNum(32, lo + (this.rand() % (hi - lo + 1))), W, false); } };
      }
      case '$clog2': {
        const f = args[0].ev(args[0].w, false);
        return { w: 32, s: true, ev: (W, sg) => () => { const v = f().v; let r = 0; let k = 1n; while (k < v) { k <<= 1n; r++; } return resize(V.fromNum(32, r, true), W, sg); } };
      }
      case '$bits':
        return { w: 32, s: true, ev: (W) => () => V.fromNum(W, args[0].w) };
      case '$countones': {
        const f = args[0].ev(args[0].w, false);
        return { w: 32, s: false, ev: (W) => () => { let v = f().v, c = 0; while (v) { c += Number(v & 1n); v >>= 1n; } return V.fromNum(W, c); } };
      }
      default:
        throw this.err(`Unsupported system function ${name}`, n);
    }
  }

  rand() {
    // xorshift32
    let x = this.seed | 0 || 1;
    x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
    this.seed = x;
    return x >>> 0;
  }

  getFunc(name, scope, node) {
    const f = scope.mod.funcs.get(name);
    if (!f) throw this.err(`'${name}' is not a declared function`, node);
    if (f.compiled) return f.compiled;
    if (f.compiling) throw this.err(`Recursive function '${name}' is not supported`, node);
    f.compiling = true;
    const d = f.def;
    const fs = new Scope(scope.mod.prefix + name + '.', f.scope, scope.mod);
    let w = 1, msb = 0, lsb = 0;
    if (d.range) { msb = this.constInt(d.range.msb, f.scope, 'Range'); lsb = this.constInt(d.range.lsb, f.scope, 'Range'); w = Math.abs(msb - lsb) + 1; }
    const ret = new Signal(fs.prefix + name, w, msb, lsb, d.signed, 'reg', null);
    ret.local = true; ret.rec = false;
    fs.names.set(name, { k: 'sig', sig: ret });
    fs.portDirs = new Map();
    const inputs = [];
    for (const decl of d.decls) {
      if (decl.t === 'param') { this.elabParam(decl, fs, new Map()); continue; }
      const kind = decl.kind === 'integer' ? 'integer' : 'reg';
      this.elabDecl({ ...decl, kind, dir: null }, fs);
      for (const nm of decl.names) {
        const s = fs.names.get(nm.name).sig;
        s.local = true; s.rec = false;
        if (decl.dir === 'input') inputs.push(s);
      }
    }
    const prevR = this.curReads, prevW = this.curWrites;
    const reads = new Set();
    this.curReads = reads; this.curWrites = null;
    let body;
    try { body = this.cs(d.s, fs); } finally { this.curReads = prevR; this.curWrites = prevW; }
    if (!body.sync) throw this.err(`Function '${name}' cannot contain delays or event controls`, d);
    f.compiled = { ret, inputs, body: body.fn, reads };
    f.compiling = false;
    return f.compiled;
  }

  cxFunc(n, scope) {
    const fc = this.getFunc(n.name, scope, n);
    if (n.args.length !== fc.inputs.length) throw this.err(`Function '${n.name}' expects ${fc.inputs.length} argument(s), got ${n.args.length}`, n);
    if (this.curReads) for (const s of fc.reads) this.curReads.add(s);
    const args = n.args.map((a, i) => { const c = this.cx(a, scope); const w = fc.inputs[i].w; return { f: c.ev(Math.max(c.w, w), c.s), w }; });
    const ret = fc.ret;
    const f = () => {
      for (let i = 0; i < args.length; i++) fc.inputs[i].value = resize(args[i].f(), args[i].w, false);
      ret.value = allX(ret.w);
      fc.body();
      return ret.value;
    };
    return { w: ret.w, s: ret.s, ev: (W, sg) => (W === ret.w ? f : () => resize(f(), W, sg)) };
  }

  // ================= lvalues =================
  // returns { w, prepare: () => (val) => void }
  clv(n, scope, cont, ctx) {
    const self = this;
    if (n.t === 'cat') {
      const parts = n.items.map((i) => this.clv(i, scope, cont, ctx));
      const w = parts.reduce((s, p) => s + p.w, 0);
      return {
        w, prepare: () => {
          const cs = parts.map((p) => p.prepare());
          return (val) => {
            let sh = w;
            for (let i = 0; i < parts.length; i++) {
              sh -= parts[i].w;
              cs[i](extract(val, sh, parts[i].w));
            }
          };
        },
      };
    }
    let root = n;
    while (root.t !== 'id') {
      if (!root.base) throw this.err('Invalid assignment target', n);
      root = root.base;
    }
    let r = scope.lookup(root.name);
    if (!r) {
      if (cont) r = { k: 'sig', sig: this.implicitNet(root.name, scope, root) };
      else throw this.err(`'${root.name}' is not declared`, root);
    }
    if (r.k !== 'sig') throw this.err(`Cannot assign to parameter '${root.name}'`, root);
    const sig = r.sig;
    if (this.curWrites) this.curWrites.add(sig);
    if (ctx === 'proc' && sig.kind === 'wire' && !sig.local)
      throw this.err(`'${root.name}' is a wire — it can't be assigned inside an always/initial block. Declare it as 'reg' (e.g. output reg ${root.name})`, root);
    if (ctx === 'assign' && (sig.kind === 'reg') && !sig.local)
      throw this.err(`'${root.name}' is a reg — use a wire for 'assign' statements, or assign it inside an always block`, root);
    const off = (i) => sig.bitOffset(i);
    if (n.t === 'id') {
      if (sig.arr) throw this.err(`Memory '${root.name}' must be indexed when assigned`, n);
      const fn = (val) => self.setSig(sig, val);
      return { w: sig.w, sig, prepare: () => fn };
    }
    if (n.t === 'idx' && n.base.t === 'id' && sig.arr) {
      const ix = this.cx(n.index, scope);
      const fi = ix.ev(ix.w, ix.s);
      return {
        w: sig.w, prepare: () => {
          const i = fi();
          if (i.x) return () => {};
          const k = Number(ix.s ? V.toSignedBig(i.v, i.w) : i.v) - sig.arr.lo;
          if (k < 0 || k >= sig.arr.len) return () => {};
          return (val) => self.setWord(sig, k, val);
        },
      };
    }
    if (n.t === 'idx' && n.base.t === 'idx' && sig.arr) {
      // mem[i][b]
      const wi = this.cx(n.base.index, scope), fw = wi.ev(wi.w, wi.s);
      const bi = this.cx(n.index, scope), fb = bi.ev(bi.w, bi.s);
      return {
        w: 1, prepare: () => {
          const i = fw(), b = fb();
          if (i.x || b.x) return () => {};
          const k = Number(i.v) - sig.arr.lo, o = off(Number(b.v));
          if (k < 0 || k >= sig.arr.len || o < 0 || o >= sig.w) return () => {};
          return (val) => self.setWord(sig, k, insert(sig.words[k], o, 1, val));
        },
      };
    }
    if (n.base.t !== 'id') throw this.err('Unsupported assignment target', n);
    if (sig.arr) throw this.err(`Memory '${root.name}' needs a word index`, n);
    if (n.t === 'idx') {
      const ix = this.cx(n.index, scope);
      const fi = ix.ev(ix.w, ix.s);
      return {
        w: 1, prepare: () => {
          const i = fi();
          if (i.x) return () => {};
          const o = off(Number(ix.s ? V.toSignedBig(i.v, i.w) : i.v));
          if (o < 0 || o >= sig.w) return () => {};
          return (val) => self.setSig(sig, insert(sig.value, o, 1, val));
        },
      };
    }
    if (n.t === 'part') {
      const a = this.constInt(n.msb, scope, 'Part-select bound'), b = this.constInt(n.lsb, scope, 'Part-select bound');
      const lo = Math.min(off(a), off(b)), pw = Math.abs(a - b) + 1;
      const fn = (val) => self.setSig(sig, insert(sig.value, lo, pw, val));
      return { w: pw, prepare: () => fn };
    }
    if (n.t === 'ipart') {
      const pw = this.constInt(n.width, scope, 'Indexed part-select width');
      const st = this.cx(n.start, scope), fs = st.ev(st.w, st.s);
      return {
        w: pw, prepare: () => {
          const s = fs();
          if (s.x) return () => {};
          const i = Number(st.s ? V.toSignedBig(s.v, s.w) : s.v);
          const hi = n.dir === '+' ? i + pw - 1 : i, lo = n.dir === '+' ? i : i - pw + 1;
          const o = Math.min(off(hi), off(lo));
          return (val) => self.setSig(sig, insert(sig.value, o, pw, val));
        },
      };
    }
    throw this.err('Unsupported assignment target', n);
  }

  // ================= statements =================
  // returns {sync:true, fn} | {sync:false, gen}
  cs(s, scope) {
    const self = this;
    if (!s) return { sync: true, fn: () => {} };
    switch (s.t) {
      case 'null': return { sync: true, fn: () => {} };
      case 'blk': {
        let sc = scope;
        if (s.decls && s.decls.length) {
          sc = new Scope(scope.prefix + (s.name ? s.name + '.' : ''), scope, scope.mod);
          sc.portDirs = new Map();
          for (const d of s.decls) this.elabDecl(d, sc);
        }
        const parts = s.stmts.map((x) => this.cs(x, sc));
        if (parts.every((p) => p.sync)) {
          const fns = parts.map((p) => p.fn);
          if (fns.length === 1) return { sync: true, fn: fns[0] };
          return { sync: true, fn: () => { for (let i = 0; i < fns.length; i++) fns[i](); } };
        }
        return {
          sync: false, gen: function* () {
            for (const p of parts) { if (p.sync) p.fn(); else yield* p.gen(); }
          },
        };
      }
      case 'assign': {
        const lhs = this.clv(s.lhs, scope, false, 'proc');
        const rhs = this.cx(s.rhs, scope);
        const W = Math.max(lhs.w, rhs.w);
        const f = rhs.ev(W, rhs.s);
        const lw = lhs.w;
        let dly = null;
        if (s.delay) dly = this.delayFn(s.delay, scope);
        if (s.nb) {
          const fn = () => {
            const v = resize(f(), lw, false);
            const commit = lhs.prepare();
            if (dly) self.scheduleAt(self.time + dly(), { name: 'nba', comb: () => commit(v), queued: false, running: false, static: true, oneshot: true });
            else self.nba.push(() => commit(v));
          };
          return { sync: true, fn };
        }
        if (dly) {
          return { sync: false, gen: function* () { const v = resize(f(), lw, false); yield { d: dly() }; lhs.prepare()(v); } };
        }
        return { sync: true, fn: () => lhs.prepare()(resize(f(), lw, false)) };
      }
      case 'if': {
        const c = this.cx(s.c, scope);
        const fc = c.ev(c.w, c.s);
        const th = this.cs(s.th, scope), el = this.cs(s.el, scope);
        if (th.sync && el.sync) {
          const a = th.fn, b = el.fn;
          return { sync: true, fn: () => { if (truth(fc()) === 1) a(); else b(); } };
        }
        return {
          sync: false, gen: function* () {
            const br = truth(fc()) === 1 ? th : el;
            if (br.sync) br.fn(); else yield* br.gen();
          },
        };
      }
      case 'case': {
        const e = this.cx(s.e, scope);
        const items = s.items.map((it) => ({
          def: !!it.def,
          exprs: it.def ? [] : it.exprs.map((x) => this.cx(x, scope)),
          body: this.cs(it.s, scope),
          line: it.s?.line,
        }));
        const W = Math.max(e.w, ...items.flatMap((i) => i.exprs.map((x) => x.w)));
        const fe = e.ev(W, false);
        for (const it of items) it.fns = it.exprs.map((x) => x.ev(W, false));
        const kind = s.kind;
        const match = (a, b) => {
          if (kind === 'case') return a.v === b.v && a.x === b.x;
          // casez: z/? are don't care ; casex: x and z don't care
          let dc;
          if (kind === 'casez') dc = (a.x & a.v) | (b.x & b.v);
          else dc = a.x | b.x;
          return (a.v & ~dc) === (b.v & ~dc) && (a.x & ~dc) === (b.x & ~dc);
        };
        const pick = () => {
          const v = fe();
          let def = null;
          for (const it of items) {
            if (it.def) { def = it; continue; }
            for (const f of it.fns) if (match(v, f())) return it;
          }
          return def;
        };
        if (items.every((i) => i.body.sync)) return { sync: true, fn: () => { const it = pick(); if (it) it.body.fn(); } };
        return { sync: false, gen: function* () { const it = pick(); if (it) { if (it.body.sync) it.body.fn(); else yield* it.body.gen(); } } };
      }
      case 'for': {
        const init = this.cs(s.init, scope), step = this.cs(s.step, scope), body = this.cs(s.body, scope);
        const c = this.cx(s.c, scope), fc = c.ev(c.w, c.s);
        if (body.sync) return { sync: true, fn: () => { for (init.fn(); truth(fc()) === 1; step.fn()) { self.tick(s); body.fn(); } } };
        return { sync: false, gen: function* () { for (init.fn(); truth(fc()) === 1; step.fn()) { self.tick(s); yield* body.gen(); } } };
      }
      case 'while': {
        const body = this.cs(s.body, scope);
        const c = this.cx(s.c, scope), fc = c.ev(c.w, c.s);
        if (body.sync) return { sync: true, fn: () => { while (truth(fc()) === 1) { self.tick(s); body.fn(); } } };
        return { sync: false, gen: function* () { while (truth(fc()) === 1) { self.tick(s); yield* body.gen(); } } };
      }
      case 'repeat': {
        const body = this.cs(s.body, scope);
        const c = this.cx(s.c, scope), fc = c.ev(c.w, c.s);
        const cnt = () => { const v = fc(); return v.x ? 0 : Number(v.v); };
        if (body.sync) return { sync: true, fn: () => { for (let i = cnt(); i > 0; i--) { self.tick(s); body.fn(); } } };
        return { sync: false, gen: function* () { for (let i = cnt(); i > 0; i--) { self.tick(s); yield* body.gen(); } } };
      }
      case 'forever': {
        const body = this.cs(s.body, scope);
        if (body.sync) throw this.err('forever loop without a delay or event would hang the simulation', s);
        return { sync: false, gen: function* () { for (;;) { self.tick(s); yield* body.gen(); } } };
      }
      case 'delay': {
        const d = this.delayFn(s.d, scope);
        const body = this.cs(s.s, scope);
        return { sync: false, gen: function* () { yield { d: d() }; if (body.sync) body.fn(); else yield* body.gen(); } };
      }
      case 'event': {
        const body = this.cs(s.s, scope);
        let items;
        if (s.ev.star) {
          const reads = new Set(), writes = new Set();
          const pr = this.curReads, pw = this.curWrites;
          this.curReads = reads; this.curWrites = writes;
          try { this.cs(s.s, scope); } finally { this.curReads = pr; this.curWrites = pw; }
          for (const w of writes) reads.delete(w);
          if (pr) for (const r of reads) pr.add(r);
          const sigs = [...reads];
          items = () => sigs.map((sig) => ({ sig, fn: () => sig.value, edge: null }));
        } else {
          const compiled = s.ev.list.map((e) => {
            const reads = new Set();
            const pr = this.curReads;
            this.curReads = reads;
            let c;
            try { c = this.cx(e.e, scope); } finally { this.curReads = pr; }
            return { sigs: [...reads], fn: c.ev(c.w, false), edge: e.edge };
          });
          items = () => compiled.flatMap((c) => c.sigs.map((sig) => ({ sig, fn: c.fn, edge: c.edge })));
        }
        return { sync: false, gen: function* () { yield { ev: items() }; if (body.sync) body.fn(); else yield* body.gen(); } };
      }
      case 'wait': {
        const reads = new Set();
        const pr = this.curReads;
        this.curReads = reads;
        let c;
        try { c = this.cx(s.c, scope); } finally { this.curReads = pr; }
        const fc = c.ev(c.w, c.s);
        const sigs = [...reads];
        const body = this.cs(s.s, scope);
        return {
          sync: false, gen: function* () {
            while (truth(fc()) !== 1) yield { ev: sigs.map((sig) => ({ sig, fn: () => sig.value, edge: null })) };
            if (body.sync) body.fn(); else yield* body.gen();
          },
        };
      }
      case 'systask': return this.csSysTask(s, scope);
      case 'taskcall': return this.csTaskCall(s, scope);
      default:
        throw this.err('Unsupported statement', s);
    }
  }

  delayFn(node, scope) {
    const c = this.cx(node, scope);
    if (c.real !== undefined) { const r = c.real; return () => r; }
    const f = c.ev(c.w, c.s);
    return () => { const v = f(); return v.x ? 0 : Number(v.v); };
  }

  csTaskCall(s, scope) {
    const t = scope.mod.tasks.get(s.name);
    if (!t) throw this.err(`'${s.name}' is not a declared task`, s);
    if (!t.compiled) {
      const d = t.def;
      const ts = new Scope(scope.mod.prefix + s.name + '.', t.scope, scope.mod);
      ts.portDirs = new Map();
      const ports = [];
      for (const decl of d.decls) {
        const kind = decl.kind === 'integer' ? 'integer' : 'reg';
        this.elabDecl({ ...decl, kind, dir: null }, ts);
        for (const nm of decl.names) {
          const sg = ts.names.get(nm.name).sig;
          sg.local = true; sg.rec = false;
          if (decl.dir) ports.push({ sig: sg, dir: decl.dir });
        }
      }
      t.compiled = { ports, body: null };
      t.compiled.body = this.cs(d.s, ts);
    }
    const tc = t.compiled;
    if (s.args.length !== tc.ports.length) throw this.err(`Task '${s.name}' expects ${tc.ports.length} argument(s)`, s);
    const ins = [], outs = [];
    s.args.forEach((a, i) => {
      const p = tc.ports[i];
      if (p.dir === 'input' || p.dir === 'inout') { const c = this.cx(a, scope); ins.push({ sig: p.sig, f: c.ev(Math.max(c.w, p.sig.w), c.s) }); }
      if (p.dir === 'output' || p.dir === 'inout') outs.push({ sig: p.sig, lv: this.clv(a, scope, false, 'proc') });
    });
    const body = tc.body;
    return {
      sync: false, gen: function* () {
        for (const i of ins) i.sig.value = resize(i.f(), i.sig.w, false);
        if (body.sync) body.fn(); else yield* body.gen();
        for (const o of outs) o.lv.prepare()(resize(o.sig.value, o.lv.w, false));
      },
    };
  }

  csSysTask(s, scope) {
    const self = this;
    const name = s.name;
    const mkFmt = () => this.compileFormat(s.args, scope, name, s);
    switch (name) {
      case '$display': case '$displayb': case '$displayh': case '$write': case '$error': case '$warning': case '$info': case '$fatal': {
        const f = mkFmt();
        const nl = name !== '$write';
        const prefix = name === '$error' ? 'ERROR: ' : name === '$warning' ? 'WARNING: ' : name === '$fatal' ? 'FATAL: ' : '';
        return {
          sync: true, fn: () => {
            self.print(prefix + f(), nl, name === '$error' || name === '$fatal' ? 'err' : undefined);
            if (name === '$fatal') throw new Finish();
          },
        };
      }
      case '$strobe': {
        const f = mkFmt();
        return { sync: true, fn: () => self.strobes.push(f) };
      }
      case '$monitor': {
        const f = mkFmt();
        return { sync: true, fn: () => { self.monitors = [{ f, key: f.key, last: null }]; } };
      }
      case '$finish': case '$stop':
        return { sync: true, fn: () => { throw new Finish(); } };
      case '$dumpfile': case '$dumpvars': case '$dumpon': case '$dumpoff': case '$dumpall': case '$timeformat': case '$monitoron': case '$monitoroff': case '$printtimescale':
        return { sync: true, fn: () => {} };
      case '$readmemh': case '$readmemb':
        throw this.err(`${name} is not available in the browser simulator — initialize memories with an initial block instead`, s);
      case '$random': case '$urandom': return { sync: true, fn: () => self.rand() };
      default:
        throw this.err(`Unsupported system task ${name}`, s);
    }
  }

  print(text, nl = true, kind) {
    if (this.out.length >= this.maxOut) {
      if (this.out.length === this.maxOut) this.out.push({ t: this.time, text: '… output truncated', kind: 'warn' });
      return;
    }
    const last = this.out[this.out.length - 1];
    if (last && last.open) { last.text += text; last.open = nl ? false : true; if (kind) last.kind = kind; return; }
    this.out.push({ t: this.time, text, open: !nl, kind });
  }

  compileFormat(args, scope, name, node) {
    const parts = [];
    let i = 0;
    const defRadix = name === '$displayb' ? 'b' : name === '$displayh' ? 'h' : 'd';
    const compileArg = (a) => {
      if (!a) return { f: () => new Val(1, 0n), w: 1, s: false };
      const c = this.cx(a, scope);
      return { f: c.ev(c.w, c.s), w: c.w, s: c.s, str: c.str, sys: a.t === 'call' && a.sys ? a.name : null };
    };
    if (args.length && args[0] && args[0].t === 'str') {
      const fmt = args[0].value;
      i = 1;
      let lit = '';
      for (let k = 0; k < fmt.length; k++) {
        const ch = fmt[k];
        if (ch !== '%') { lit += ch; continue; }
        let j = k + 1, width = '';
        while (/[0-9]/.test(fmt[j] || '')) width += fmt[j++];
        const spec = (fmt[j] || '').toLowerCase();
        k = j;
        if (spec === '%') { lit += '%'; continue; }
        if (lit) { const l = lit; parts.push(() => l); lit = ''; }
        if (spec === 'm') { const m = scope.mod.prefix.slice(0, -1); parts.push(() => m); continue; }
        const a = args[i++];
        if (!a) { parts.push(() => `%${spec}`); continue; }
        const ca = compileArg(a);
        const fp = () => fmtVal(ca.f(), spec, width === '' ? null : parseInt(width, 10), ca);
        if (ca.sys === '$time' || ca.sys === '$realtime' || ca.sys === '$stime') fp.isTime = true;
        parts.push(fp);
      }
      if (lit) { const l = lit; parts.push(() => l); }
    }
    for (; i < args.length; i++) {
      const a = args[i];
      if (a && a.t === 'str') { const v = a.value; parts.push(() => v); continue; }
      const ca = compileArg(a);
      const fp = () => fmtVal(ca.f(), ca.sys === '$time' ? 't' : defRadix, null, ca);
      if (ca.sys === '$time' || ca.sys === '$realtime' || ca.sys === '$stime') fp.isTime = true;
      parts.push(fp);
    }
    const f = () => parts.map((p) => p()).join('');
    f.key = () => parts.map((p) => (p.isTime ? '' : p())).join('\u0001');
    return f;
  }

  // ================= runtime =================
  setSig(sig, val) {
    const old = sig.value;
    if (old.v === val.v && old.x === val.x) return;
    sig.value = sig.s === val.s && val.w === sig.w ? val : new Val(sig.w, val.v, val.x, sig.s);
    if (sig.local) return;
    if (sig.rec && this.waveCount < this.maxWave) {
      const wv = sig.wave;
      const last = wv[wv.length - 1];
      if (last && last[0] === this.time) last[1] = sig.value;
      else { wv.push([this.time, sig.value]); this.waveCount++; }
    }
    this.notify(sig, old);
  }

  setWord(sig, k, val) {
    const old = sig.words[k];
    const nv = resize(val, sig.w, false);
    if (old.v === nv.v && old.x === nv.x) return;
    sig.words[k] = new Val(sig.w, nv.v, nv.x, sig.s);
    sig.memVersion = (sig.memVersion || 0) + 1;
    this.notify(sig, null);
  }

  notify(sig) {
    for (const c of sig.combs) {
      const p = c.p;
      if (c.items) {
        let trig = false;
        for (const item of c.items) {
          const nv = item.fn();
          const pv = item.prev;
          item.prev = nv;
          if (pv === null) continue;
          if (!trig && edgeMatch(pv, nv, item.edge)) trig = true;
        }
        if (!trig || p.running || p.queued) continue;
      } else if (p.running || p.queued) continue;
      p.queued = true;
      this.active.push(p);
    }
    if (sig.waiters.size) {
      for (const wt of [...sig.waiters]) {
        if (wt.done) continue;
        let trig = false;
        for (const item of wt.items) {
          if (item.sig !== sig) continue;
          const nv = item.fn();
          const pv = item.prev;
          item.prev = nv;
          if (edgeMatch(pv, nv, item.edge)) trig = true;
        }
        if (trig) {
          wt.done = true;
          for (const item of wt.items) item.sig.waiters.delete(wt);
          this.active.push(wt.p);
        }
      }
    }
  }

  scheduleAt(t, p) {
    const h = this.timed;
    const e = [t, this.seq++, p];
    h.push(e);
    let i = h.length - 1;
    while (i > 0) {
      const pi = (i - 1) >> 1;
      if (cmpE(h[pi], e) <= 0) break;
      h[i] = h[pi]; i = pi;
    }
    h[i] = e;
  }
  popTimed() {
    const h = this.timed;
    const top = h[0];
    const last = h.pop();
    if (h.length) {
      let i = 0;
      const n = h.length;
      for (;;) {
        let l = 2 * i + 1, r = l + 1, m = i;
        if (l < n && cmpE(h[l], last) < 0) m = l;
        if (r < n && cmpE(h[r], m === i ? last : h[m]) < 0) m = r;
        if (m === i) break;
        h[i] = h[m]; i = m;
      }
      h[i] = last;
    }
    return top;
  }

  resume(p) {
    if (p.static) {
      p.queued = false;
      if (p.oneshot) { p.comb(); return; }
      p.running = true;
      try { p.comb(); } finally { p.running = false; }
      return;
    }
    if (p.done) return;
    if (!p.it) p.it = p.genFn();
    const r = p.it.next();
    if (r.done) { p.done = true; return; }
    const y = r.value;
    if (y.d !== undefined) {
      if (y.d <= 0) this.inactive.push(p);
      else this.scheduleAt(this.time + y.d, p);
    } else if (y.ev) {
      if (!y.ev.length) { p.done = true; return; } // waits forever
      const wt = { p, items: y.ev, done: false };
      for (const item of y.ev) { item.prev = item.fn(); item.sig.waiters.add(wt); }
    }
  }

  // record initial values for waveforms
  recordInit() {
    for (const s of this.signals) if (s.rec && !s.wave.length) { s.wave.push([0, s.value]); this.waveCount++; }
  }

  run(maxTime = 100000) {
    this.recordInit();
    this.stopReason = 'idle';
    try {
      for (;;) {
        let resumes = 0;
        for (;;) {
          while (this.active.length) {
            const q = this.active;
            this.active = [];
            for (let i = 0; i < q.length; i++) {
              this.resume(q[i]);
              if (++resumes > 2_000_000) throw new VerilogError(`Simulation got stuck at time ${this.time} — likely a combinational loop (a signal that depends on itself)`, 0, 1);
            }
          }
          if (this.inactive.length) { this.active = this.inactive; this.inactive = []; continue; }
          if (this.nba.length) {
            const q = this.nba;
            this.nba = [];
            for (const f of q) f();
            continue;
          }
          break;
        }
        this.endOfStep();
        if (!this.timed.length) break;
        const t = this.timed[0][0];
        if (t > maxTime) { this.stopReason = 'maxtime'; break; }
        this.time = t;
        while (this.timed.length && this.timed[0][0] === t) this.active.push(this.popTimed()[2]);
        if (this.steps > this.maxSteps) throw new VerilogError('Simulation step limit reached', 0, 1);
      }
    } catch (e) {
      if (e instanceof Finish) { this.endOfStep(); this.stopReason = 'finish'; this.finished = true; }
      else throw e;
    }
    return this;
  }

  endOfStep() {
    for (const f of this.strobes) this.print(f());
    this.strobes = [];
    for (const m of this.monitors) {
      const k = m.key();
      if (k !== m.last) { m.last = k; this.print(m.f()); }
    }
  }

  // ---- helpers for external drivers ----
  find(name) {
    return this.signals.find((s) => s.name === name) || null;
  }
}

function cmpE(a, b) { return a[0] - b[0] || a[1] - b[1]; }

function edgeMatch(pv, nv, edge) {
  if (!edge) return pv.v !== nv.v || pv.x !== nv.x || pv.w !== nv.w;
  const pb = (pv.x & 1n) ? 2 : Number(pv.v & 1n);
  const nb = (nv.x & 1n) ? 2 : Number(nv.v & 1n);
  if (pb === nb) return false;
  if (edge === 'pos') return (pb === 0 && nb !== 0) || (pb === 2 && nb === 1);
  return (pb === 1 && nb !== 1) || (pb === 2 && nb === 0);
}

export function extract(v, lo, w) {
  const m = maskOf(w);
  if (lo >= 0 && lo + w <= v.w) {
    const b = BigInt(lo);
    return new Val(w, (v.v >> b) & m, (v.x >> b) & m);
  }
  // out of range bits are x
  let rv = 0n, rx = 0n;
  for (let i = w - 1; i >= 0; i--) {
    const k = lo + i;
    rv <<= 1n; rx <<= 1n;
    if (k < 0 || k >= v.w) rx |= 1n;
    else { const b = BigInt(k); rv |= (v.v >> b) & 1n; rx |= (v.x >> b) & 1n; }
  }
  return new Val(w, rv, rx);
}

export function insert(old, lo, w, val) {
  let v = old.v, x = old.x;
  for (let i = 0; i < w; i++) {
    const k = lo + i;
    if (k < 0 || k >= old.w) continue;
    const b = BigInt(k), bi = BigInt(i);
    const m = 1n << b;
    v = (v & ~m) | (((val.v >> bi) & 1n) << b);
    x = (x & ~m) | (((val.x >> bi) & 1n) << b);
  }
  return new Val(old.w, v, x, old.s);
}

function fmtVal(v, spec, width, meta) {
  let s;
  switch (spec) {
    case 'b': s = V.toBin(v); break;
    case 'h': case 'x': s = V.toHex(v); break;
    case 'o': s = V.toOct(v); break;
    case 'c': s = String.fromCharCode(Number(v.v & 255n)); break;
    case 's': {
      let str = '';
      for (let i = Math.ceil(v.w / 8) - 1; i >= 0; i--) { const c = Number((v.v >> BigInt(i * 8)) & 255n); if (c) str += String.fromCharCode(c); }
      s = str; break;
    }
    case 't': s = V.toDec(v, false); if (width === null) return s.padStart(20); break;
    case 'e': case 'f': case 'g': s = V.toDec(v); break;
    default: {
      const sg = meta && meta.s !== undefined ? meta.s : v.s;
      s = V.toDec(v, sg);
      if (width === null) return s.padStart(V.decWidth(v.w, sg));
    }
  }
  if (width === null || width === 0) {
    if (width === 0 && (spec === 'b' || spec === 'h' || spec === 'x' || spec === 'o')) s = s.replace(/^0+(?=.)/, '');
    return s;
  }
  return s.padStart(width);
}
