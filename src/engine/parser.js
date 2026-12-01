import { tokenize, VerilogError } from './lexer.js';
import { maskOf } from './value.js';

function numFromToken(t) {
  const base = t.base;
  const digits = t.digits.toLowerCase();
  let v = 0n, x = 0n, w;
  if (base === 'd') {
    if (/^[xz?]$/.test(digits)) {
      w = t.size ?? 32;
      x = maskOf(w);
      v = digits === 'x' ? 0n : maskOf(w);
    } else {
      if (!/^[0-9]+$/.test(digits)) throw new VerilogError(`Invalid decimal literal '${digits}'`, t.line, t.col);
      v = BigInt(digits);
      w = t.size ?? 32;
    }
  } else {
    const bits = base === 'b' ? 1 : base === 'o' ? 3 : 4;
    const radix = 1 << bits;
    for (const d of digits) {
      v <<= BigInt(bits); x <<= BigInt(bits);
      const dm = BigInt(radix - 1);
      if (d === 'x') x |= dm;
      else if (d === 'z' || d === '?') { x |= dm; v |= dm; }
      else {
        const n = parseInt(d, 16);
        if (isNaN(n) || n >= radix) throw new VerilogError(`Invalid digit '${d}' in base-${base} literal`, t.line, t.col);
        v |= BigInt(n);
      }
    }
    const natural = digits.length * bits;
    w = t.size ?? Math.max(32, natural);
    // x/z extension when leftmost digit is x/z
    if (w > natural) {
      const topBit = BigInt(natural - 1);
      if ((x >> topBit) & 1n) {
        const ext = maskOf(w) & ~maskOf(natural);
        x |= ext;
        if ((v >> topBit) & 1n) v |= ext;
      }
    }
  }
  if (w === 0) throw new VerilogError('Zero-width literal', t.line, t.col);
  const m = maskOf(w);
  return { t: 'num', w, v: v & m, x: x & m, s: t.size == null && base === 'd' ? true : t.signed, sized: t.size != null, line: t.line };
}

const BIN_PREC = [
  ['||'], ['&&'], ['|'], ['^', '^~', '~^'], ['&'], ['==', '!=', '===', '!=='], ['<', '<=', '>', '>='],
  ['<<', '>>', '<<<', '>>>'], ['+', '-'], ['*', '/', '%'], ['**'],
];
const UNARY = new Set(['+', '-', '!', '~', '&', '|', '^', '~&', '~|', '~^', '^~']);
const GATES = new Set(['and', 'or', 'not', 'nand', 'nor', 'xor', 'xnor', 'buf']);

export function parse(src) {
  const toks = tokenize(src);
  let p = 0;
  const peek = (k = 0) => toks[Math.min(p + k, toks.length - 1)];
  const err = (msg, t = peek()) => new VerilogError(msg, t.line, t.col);
  const is = (v, k = 0) => { const t = peek(k); return (t.t === 'op' || t.t === 'kw') && t.v === v; };
  const accept = (v) => { if (is(v)) { p++; return true; } return false; };
  const expect = (v, what) => {
    if (is(v)) return toks[p++];
    const t = peek();
    throw err(`Expected '${v}'${what ? ' ' + what : ''} but found '${t.t === 'eof' ? 'end of file' : t.v ?? t.digits}'`);
  };
  const ident = (what = 'identifier') => {
    const t = peek();
    if (t.t !== 'id') throw err(`Expected ${what} but found '${t.t === 'eof' ? 'end of file' : t.v ?? t.digits}'`);
    p++;
    return t.v;
  };

  // ---------------- expressions ----------------
  function expr() {
    const c = binary(0);
    if (accept('?')) {
      const a = expr();
      expect(':', "in conditional '?:' expression");
      const b = expr();
      return { t: 'tern', c, a, b, line: c.line };
    }
    return c;
  }
  function binary(level) {
    if (level >= BIN_PREC.length) return unary();
    let a = binary(level + 1);
    for (;;) {
      const t = peek();
      if (t.t === 'op' && BIN_PREC[level].includes(t.v)) {
        p++;
        const b = level === BIN_PREC.length - 1 ? binary(level) : binary(level + 1); // ** right assoc
        a = { t: 'bin', op: t.v, a, b, line: t.line };
      } else return a;
    }
  }
  function unary() {
    const t = peek();
    if (t.t === 'op' && UNARY.has(t.v)) {
      p++;
      return { t: 'un', op: t.v, a: unary(), line: t.line };
    }
    return postfix(primary());
  }
  function postfix(e) {
    while (is('[')) {
      const t = expect('[');
      const a = expr();
      if (accept(':')) {
        const b = expr();
        expect(']');
        e = { t: 'part', base: e, msb: a, lsb: b, line: t.line };
      } else if (is('+:') || is('-:')) {
        const dir = toks[p++].v[0];
        const w = expr();
        expect(']');
        e = { t: 'ipart', base: e, start: a, width: w, dir, line: t.line };
      } else {
        expect(']');
        e = { t: 'idx', base: e, index: a, line: t.line };
      }
    }
    return e;
  }
  function primary() {
    const t = peek();
    if (t.t === 'num') { p++; return numFromToken(t); }
    if (t.t === 'real') { p++; return { t: 'real', value: t.v, line: t.line }; }
    if (t.t === 'str') { p++; return { t: 'str', value: t.v, line: t.line }; }
    if (t.t === 'sys') {
      p++;
      const args = [];
      if (accept('(')) {
        if (!is(')')) do { args.push(expr()); } while (accept(','));
        expect(')');
      }
      return { t: 'call', name: t.v, args, sys: true, line: t.line };
    }
    if (t.t === 'id') {
      p++;
      let name = t.v;
      while (is('.') && peek(1).t === 'id') { p++; name += '.' + toks[p++].v; }
      if (is('(')) {
        p++;
        const args = [];
        if (!is(')')) do { args.push(expr()); } while (accept(','));
        expect(')');
        return { t: 'call', name, args, line: t.line };
      }
      return { t: 'id', name, line: t.line };
    }
    if (is('(')) {
      p++;
      const e = expr();
      expect(')', 'to close parenthesis');
      return e;
    }
    if (is('{')) {
      p++;
      const first = expr();
      if (is('{')) { // replication
        p++;
        const items = [];
        do { items.push(expr()); } while (accept(','));
        expect('}');
        expect('}');
        return { t: 'rep', count: first, items, line: t.line };
      }
      const items = [first];
      while (accept(',')) items.push(expr());
      expect('}', 'to close concatenation');
      return { t: 'cat', items, line: t.line };
    }
    throw err(`Unexpected '${t.t === 'eof' ? 'end of file' : t.v}' in expression`);
  }

  // lvalue: id with selects, or concat of lvalues
  function lvalue() {
    const t = peek();
    if (is('{')) {
      p++;
      const items = [];
      do { items.push(lvalue()); } while (accept(','));
      expect('}');
      return { t: 'cat', items, line: t.line };
    }
    const name = ident('assignment target');
    return postfix({ t: 'id', name, line: t.line });
  }

  // ---------------- statements ----------------
  function delayValue() {
    // after '#'
    if (is('(')) { p++; const e = expr(); expect(')'); return e; }
    const t = peek();
    if (t.t === 'num') { p++; return numFromToken(t); }
    if (t.t === 'real') { p++; return { t: 'real', value: t.v, line: t.line }; }
    if (t.t === 'id') { p++; return { t: 'id', name: t.v, line: t.line }; }
    throw err('Expected delay value after #');
  }
  function eventControl() {
    // after '@'
    const t = peek();
    if (accept('*')) return { star: true };
    if (t.t === 'id') { p++; return { list: [{ edge: null, e: { t: 'id', name: t.v, line: t.line } }] }; }
    expect('(', "after '@'");
    if (accept('*')) { expect(')'); return { star: true }; }
    if (is('*') === false && is(')')) throw err('Empty event list');
    const list = [];
    do {
      let edge = null;
      if (accept('posedge')) edge = 'pos';
      else if (accept('negedge')) edge = 'neg';
      list.push({ edge, e: expr() });
    } while (accept('or') || accept(','));
    expect(')', 'to close event list');
    return { list };
  }
  function stmtOrNull() {
    if (accept(';')) return { t: 'null' };
    return stmt();
  }
  function stmt() {
    const t = peek();
    const line = t.line;
    if (accept('begin')) {
      let name = null;
      if (accept(':')) name = ident('block name');
      const stmts = [];
      const decls = [];
      while (!is('end')) {
        if (peek().t === 'eof') throw err("Missing 'end' for 'begin'", t);
        if (is('reg') || is('integer') || is('logic')) { decls.push(declaration(null)); continue; }
        stmts.push(stmt());
      }
      expect('end');
      if (accept(':')) ident();
      return { t: 'blk', stmts, decls, name, line };
    }
    if (accept('if')) {
      expect('(', "after 'if'");
      const c = expr();
      expect(')', 'to close if condition');
      const th = stmtOrNull();
      let el = null;
      if (accept('else')) el = stmtOrNull();
      return { t: 'if', c, th, el, line };
    }
    if (is('case') || is('casez') || is('casex')) {
      const kind = toks[p++].v;
      expect('(');
      const e = expr();
      expect(')');
      const items = [];
      while (!accept('endcase')) {
        if (peek().t === 'eof') throw err("Missing 'endcase'", t);
        if (accept('default')) {
          accept(':');
          items.push({ def: true, s: stmtOrNull() });
        } else {
          const exprs = [];
          do { exprs.push(expr()); } while (accept(','));
          expect(':', 'after case item');
          items.push({ exprs, s: stmtOrNull() });
        }
      }
      return { t: 'case', kind, e, items, line };
    }
    if (accept('for')) {
      expect('(');
      if (is('integer') || is('int') || (peek().t === 'id' && peek().v === 'int')) p++;
      const init = assignNoSemi();
      expect(';');
      const c = expr();
      expect(';');
      const step = forStep();
      expect(')');
      const body = stmtOrNull();
      return { t: 'for', init, c, step, body, line };
    }
    if (accept('while')) {
      expect('('); const c = expr(); expect(')');
      return { t: 'while', c, body: stmtOrNull(), line };
    }
    if (accept('repeat')) {
      expect('('); const c = expr(); expect(')');
      return { t: 'repeat', c, body: stmtOrNull(), line };
    }
    if (accept('forever')) return { t: 'forever', body: stmtOrNull(), line };
    if (accept('#')) {
      const d = delayValue();
      return { t: 'delay', d, s: stmtOrNull(), line };
    }
    if (accept('@')) {
      const ev = eventControl();
      return { t: 'event', ev, s: stmtOrNull(), line };
    }
    if (accept('wait')) {
      expect('('); const c = expr(); expect(')');
      return { t: 'wait', c, s: stmtOrNull(), line };
    }
    if (accept('disable')) { ident(); expect(';'); return { t: 'null' }; }
    if (t.t === 'sys') {
      p++;
      const args = [];
      if (accept('(')) {
        if (!is(')')) do {
          if (is(',')) { args.push(null); continue; }
          args.push(expr());
        } while (accept(','));
        expect(')');
      }
      expect(';', `after ${t.v}`);
      return { t: 'systask', name: t.v, args, line };
    }
    if (t.t === 'id' && (peek(1).t === 'op' && (peek(1).v === ';' || peek(1).v === '('))) {
      // task call
      p++;
      const args = [];
      if (accept('(')) {
        if (!is(')')) do { args.push(expr()); } while (accept(','));
        expect(')');
      }
      expect(';');
      return { t: 'taskcall', name: t.v, args, line };
    }
    if (t.t === 'id' || is('{')) {
      const s = assignNoSemi();
      expect(';', 'after assignment');
      return s;
    }
    if (t.t === 'kw' && ['assign', 'wire', 'always', 'initial', 'module'].includes(t.v))
      throw err(`'${t.v}' is not allowed inside a procedural block (always/initial)`);
    throw err(`Unexpected '${t.t === 'eof' ? 'end of file' : t.v}' — expected a statement`);
  }
  function forStep() {
    const t = peek();
    const lhs = lvalue();
    if (is('+') && peek(1).t === 'op' && peek(1).v === '+') { p += 2; return { t: 'assign', lhs, rhs: { t: 'bin', op: '+', a: lhs, b: { t: 'num', w: 32, v: 1n, x: 0n, s: true }, line: t.line }, nb: false, line: t.line }; }
    if (is('-') && peek(1).t === 'op' && peek(1).v === '-') { p += 2; return { t: 'assign', lhs, rhs: { t: 'bin', op: '-', a: lhs, b: { t: 'num', w: 32, v: 1n, x: 0n, s: true }, line: t.line }, nb: false, line: t.line }; }
    for (const op of ['+', '-', '*', '<<', '>>', '|', '&', '^']) {
      if (is(op) && peek(1).t === 'op' && peek(1).v === '=') { p += 2; return { t: 'assign', lhs, rhs: { t: 'bin', op, a: lhs, b: expr(), line: t.line }, nb: false, line: t.line }; }
    }
    expect('=');
    return { t: 'assign', lhs, rhs: expr(), nb: false, line: t.line };
  }
  function assignNoSemi() {
    const t = peek();
    const lhs = lvalue();
    let nb;
    if (accept('=')) nb = false;
    else if (accept('<=')) nb = true;
    else {
      // compound / increment forms
      for (const op of ['+', '-', '*', '<<', '>>', '|', '&', '^']) {
        if (is(op) && peek(1).t === 'op' && peek(1).v === '=') {
          p += 2;
          return { t: 'assign', lhs, rhs: { t: 'bin', op, a: lhs, b: expr(), line: t.line }, nb: false, line: t.line };
        }
      }
      if ((is('+') || is('-')) && peek(1).t === 'op' && peek(1).v === peek().v) {
        const op = peek().v; p += 2;
        return { t: 'assign', lhs, rhs: { t: 'bin', op, a: lhs, b: { t: 'num', w: 32, v: 1n, x: 0n, s: true }, line: t.line }, nb: false, line: t.line };
      }
      throw err("Expected '=' or '<=' in assignment");
    }
    let delay = null;
    if (accept('#')) delay = delayValue();
    const rhs = expr();
    return { t: 'assign', lhs, rhs, nb, delay, line: t.line };
  }

  // ---------------- declarations ----------------
  function range() {
    if (!is('[')) return null;
    p++;
    const msb = expr();
    expect(':', 'in range');
    const lsb = expr();
    expect(']');
    return { msb, lsb };
  }
  // dir: 'input' | 'output' | 'inout' | null
  function declaration(dir, ansi = false) {
    const line = peek().line;
    let kind = null;
    if (is('wire') || is('reg') || is('logic') || is('integer') || is('tri') || is('genvar') || is('time') || is('real')) kind = toks[p++].v;
    if (kind === 'tri') kind = 'wire';
    if (kind === 'time') kind = 'integer';
    let signed = false;
    if (accept('signed')) signed = true;
    else accept('unsigned');
    const rng = range();
    const names = [];
    for (;;) {
      const nl = peek().line;
      const name = ident('signal name');
      const arr = [];
      while (is('[')) arr.push(range());
      let init = null;
      if (accept('=')) init = expr();
      names.push({ name, arr, init, line: nl });
      if (ansi) {
        // in ANSI headers a comma may start a new direction
        if (is(',') && peek(1).t === 'id') { p++; continue; }
        break;
      }
      if (accept(',')) continue;
      break;
    }
    if (!ansi) expect(';', 'after declaration');
    return { t: 'decl', dir, kind, signed, range: rng, names, line };
  }

  function paramDecl(local, inHeader = false) {
    const line = peek().line;
    if (is('integer')) p++;
    accept('signed');
    const rng = range();
    const items = [];
    do {
      if (inHeader && is('parameter')) break;
      const name = ident('parameter name');
      expect('=', `in parameter '${name}'`);
      items.push({ name, value: expr() });
      if (inHeader && is(',') && peek(1).t === 'kw' && (peek(1).v === 'parameter' || peek(1).v === 'localparam')) break;
    } while (accept(','));
    if (!inHeader) expect(';');
    return { t: 'param', local, items, range: rng, line };
  }

  function moduleItems(endKw) {
    const items = [];
    while (!is(endKw)) {
      if (peek().t === 'eof') throw err(`Missing '${endKw}'`);
      if (endKw === 'end' && false) break;
      items.push(...moduleItem());
    }
    return items;
  }

  function genBlockItems() {
    // after 'begin' in generate
    let label = null;
    if (accept(':')) label = ident();
    const items = [];
    while (!is('end')) {
      if (peek().t === 'eof') throw err("Missing 'end' in generate block");
      items.push(...moduleItem());
    }
    expect('end');
    if (accept(':')) ident();
    return { label, items };
  }

  function genBody() {
    if (accept('begin')) return genBlockItems();
    return { label: null, items: moduleItem() };
  }

  function moduleItem() {
    const t = peek();
    const line = t.line;
    if (accept(';')) return [];
    if (accept('generate')) {
      const items = moduleItems('endgenerate');
      expect('endgenerate');
      return items;
    }
    if (is('input') || is('output') || is('inout')) {
      const dir = toks[p++].v;
      return [declaration(dir)];
    }
    if (is('wire') || is('reg') || is('logic') || is('integer') || is('genvar') || is('tri') || is('time') || is('real')) return [declaration(null)];
    if (is('supply0') || is('supply1')) {
      const v = toks[p++].v === 'supply1' ? 1n : 0n;
      const names = [];
      do { names.push({ name: ident(), arr: [], init: { t: 'num', w: 1, v, x: 0n, s: false } }); } while (accept(','));
      expect(';');
      return [{ t: 'decl', dir: null, kind: 'wire', signed: false, range: null, names, line }];
    }
    if (is('parameter') || is('localparam')) {
      const local = toks[p++].v === 'localparam';
      return [paramDecl(local)];
    }
    if (accept('assign')) {
      const out = [];
      if (accept('#')) delayValue();
      do {
        const lhs = lvalue();
        expect('=', 'in continuous assignment');
        const rhs = expr();
        out.push({ t: 'cassign', lhs, rhs, line });
      } while (accept(','));
      expect(';', 'after assign statement');
      return out;
    }
    if (is('always') || is('always_comb') || is('always_ff') || is('always_latch')) {
      const kind = toks[p++].v;
      let s = stmt();
      if (kind === 'always_comb' || kind === 'always_latch') s = { t: 'event', ev: { star: true }, s, line };
      return [{ t: 'always', kind, s, line }];
    }
    if (accept('initial')) return [{ t: 'initial', s: stmt(), line }];
    if (accept('function')) {
      accept('automatic');
      let signed = false;
      if (accept('signed')) signed = true;
      let rng = null;
      if (is('integer')) { p++; rng = { msb: { t: 'num', w: 32, v: 31n, x: 0n, s: true }, lsb: { t: 'num', w: 32, v: 0n, x: 0n, s: true } }; signed = true; }
      else if (is('reg') || is('logic')) p++;
      if (!rng) rng = range();
      const name = ident('function name');
      const decls = [];
      if (accept('(')) {
        while (!is(')')) {
          if (is('input')) { p++; decls.push(declaration('input', true)); }
          accept(',');
          if (peek().t === 'eof') throw err('Unterminated function port list');
          if (!is('input') && !is(')')) throw err('Only input ports are allowed in functions');
        }
        expect(')');
      }
      expect(';');
      const stmts = [];
      while (!is('endfunction')) {
        if (peek().t === 'eof') throw err("Missing 'endfunction'");
        if (is('input')) { p++; decls.push(declaration('input')); continue; }
        if (is('reg') || is('integer') || is('logic')) { decls.push(declaration(null)); continue; }
        if (is('parameter') || is('localparam')) { p++; decls.push(paramDecl(true)); continue; }
        stmts.push(stmt());
      }
      expect('endfunction');
      return [{ t: 'func', name, range: rng, signed, decls, s: { t: 'blk', stmts, decls: [] }, line }];
    }
    if (accept('task')) {
      accept('automatic');
      const name = ident('task name');
      const decls = [];
      if (accept('(')) {
        while (!is(')')) {
          if (is('input') || is('output') || is('inout')) { const d = toks[p++].v; decls.push(declaration(d, true)); }
          accept(',');
          if (peek().t === 'eof') throw err('Unterminated task port list');
        }
        expect(')');
      }
      expect(';');
      const stmts = [];
      while (!is('endtask')) {
        if (peek().t === 'eof') throw err("Missing 'endtask'");
        if (is('input') || is('output') || is('inout')) { const d = toks[p++].v; decls.push(declaration(d)); continue; }
        if (is('reg') || is('integer') || is('logic')) { decls.push(declaration(null)); continue; }
        stmts.push(stmt());
      }
      expect('endtask');
      return [{ t: 'task', name, decls, s: { t: 'blk', stmts, decls: [] }, line }];
    }
    if (accept('for')) {
      expect('(');
      if (accept('genvar')) { /* inline genvar */ }
      const init = assignNoSemi();
      expect(';');
      const c = expr();
      expect(';');
      const step = forStep();
      expect(')');
      const body = genBody();
      return [{ t: 'genfor', init, c, step, body, line }];
    }
    if (accept('if')) {
      expect('(');
      const c = expr();
      expect(')');
      const th = genBody();
      let el = null;
      if (accept('else')) el = genBody();
      return [{ t: 'genif', c, th, el, line }];
    }
    if (accept('begin')) {
      const b = genBlockItems();
      return [{ t: 'genif', c: { t: 'num', w: 1, v: 1n, x: 0n, s: false }, th: b, el: null, line }];
    }
    if (t.t === 'kw' && GATES.has(t.v)) {
      p++;
      if (accept('#')) delayValue();
      const insts = [];
      do {
        let name = null;
        if (peek().t === 'id') name = ident();
        expect('(', `in ${t.v} gate instance`);
        const args = [];
        do { args.push(expr()); } while (accept(','));
        expect(')');
        insts.push({ name, args });
      } while (accept(','));
      expect(';');
      return [{ t: 'gate', type: t.v, insts, line }];
    }
    if (t.t === 'id') {
      // module instantiation
      const mod = ident();
      const params = [];
      if (accept('#')) {
        expect('(');
        if (!is(')')) do {
          if (accept('.')) {
            const name = ident();
            expect('(');
            const e = is(')') ? null : expr();
            expect(')');
            params.push({ name, e });
          } else params.push({ name: null, e: expr() });
        } while (accept(','));
        expect(')');
      }
      const insts = [];
      do {
        const il = peek().line;
        const name = ident('instance name');
        const arr = range();
        expect('(', `in instance '${name}'`);
        const conns = [];
        if (!is(')')) do {
          if (accept('.')) {
            if (accept('*')) { conns.push({ star: true }); continue; }
            const pn = ident('port name');
            if (accept('(')) {
              const e = is(')') ? null : expr();
              expect(')');
              conns.push({ name: pn, e });
            } else conns.push({ name: pn, e: { t: 'id', name: pn, line: il } });
          } else if (is(',') || is(')')) conns.push({ name: null, e: null });
          else conns.push({ name: null, e: expr() });
        } while (accept(','));
        expect(')', `to close instance '${name}'`);
        insts.push({ name, arr, conns, line: il });
      } while (accept(','));
      expect(';', 'after module instance');
      return [{ t: 'inst', mod, params, insts, line }];
    }
    if (t.t === 'kw' && (t.v === 'module')) throw err("Missing 'endmodule' before next 'module'");
    if (t.t === 'kw' && (t.v === 'end' || t.v === 'else')) throw err(`Unexpected '${t.v}' — check your begin/end pairs`);
    if (t.t === 'kw' && ['if', 'case', 'casez', 'casex', 'while', 'repeat', 'forever'].includes(t.v))
      throw err(`'${t.v}' must be inside an always or initial block`);
    throw err(`Unexpected '${t.t === 'eof' ? 'end of file' : t.v ?? t.digits}' in module body`);
  }

  function module() {
    const line = peek().line;
    expect('module');
    const name = ident('module name');
    const params = [];
    const ports = []; // ordered port names
    const items = [];
    if (accept('#')) {
      expect('(');
      while (!is(')')) {
        if (is('parameter') || is('localparam')) { p++; }
        const d = paramDecl(false, true);
        items.push(d);
        params.push(...d.items.map((i) => i.name));
        accept(',');
        if (peek().t === 'eof') throw err('Unterminated parameter list');
      }
      expect(')');
    }
    if (accept('(')) {
      if (!is(')')) {
        if (is('input') || is('output') || is('inout')) {
          // ANSI
          let lastDir = null, lastKind = null, lastRange = null, lastSigned = false;
          while (!is(')')) {
            if (is('input') || is('output') || is('inout')) {
              lastDir = toks[p++].v;
              const d = declaration(lastDir, true);
              lastKind = d.kind; lastRange = d.range; lastSigned = d.signed;
              items.push(d);
              ports.push(...d.names.map((n) => n.name));
            } else if (peek().t === 'id') {
              // continuation like ", b" after input [3:0] a
              const d = declaration(lastDir, true);
              d.kind = d.kind ?? lastKind; d.range = d.range ?? lastRange; d.signed = d.signed || lastSigned;
              items.push(d);
              ports.push(...d.names.map((n) => n.name));
            } else throw err('Expected port declaration');
            if (!accept(',')) break;
          }
        } else {
          do {
            if (is('.')) throw err('Named port expressions are not supported');
            ports.push(ident('port name'));
          } while (accept(','));
        }
      }
      expect(')', 'to close port list');
    }
    expect(';', 'after module header');
    items.push(...moduleItems('endmodule'));
    expect('endmodule');
    return { name, ports, params, items, line };
  }

  const modules = [];
  while (peek().t !== 'eof') {
    if (is('module')) modules.push(module());
    else throw err(`Expected 'module' but found '${peek().v}'`);
  }
  return modules;
}
