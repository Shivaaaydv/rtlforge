// 4-state logic values backed by BigInt.
// For every bit: x=0 -> known (v holds 0/1); x=1 -> unknown (v=0 means 'x', v=1 means 'z').

export const maskOf = (w) => (w <= 0 ? 0n : (1n << BigInt(w)) - 1n);

export class Val {
  constructor(w, v = 0n, x = 0n, s = false) {
    const m = maskOf(w);
    this.w = w;
    this.x = x & m;
    this.v = v & m;
    this.s = s;
  }
  get hasX() { return this.x !== 0n; }
  eq(o) { return this.w === o.w && this.v === o.v && this.x === o.x; }
  toNumber() { return Number(this.v); }
}

export const mk = (w, v, x = 0n, s = false) => new Val(w, v, x, s);
export const allX = (w, s = false) => new Val(w, 0n, maskOf(w), s);
export const allZ = (w) => new Val(w, maskOf(w), maskOf(w));
export const fromNum = (w, n, s = false) => new Val(w, BigInt.asUintN(w, BigInt(Math.trunc(n))), 0n, s);

// Strip z into x (used by operators: z behaves as x)
const xv = (a) => a.v & ~a.x;

export function resize(a, W, signExt) {
  if (W === a.w) return a;
  if (W < a.w) return new Val(W, a.v, a.x, a.s);
  const top = BigInt(a.w - 1);
  let v = a.v, x = a.x;
  if (a.w > 0 && signExt) {
    const ext = maskOf(W) & ~maskOf(a.w);
    if ((a.x >> top) & 1n) { x |= ext; if ((a.v >> top) & 1n) v |= ext; }
    else if ((a.v >> top) & 1n) v |= ext;
  }
  return new Val(W, v, x, a.s);
}

export function toSignedBig(v, w) {
  if (w === 0) return 0n;
  return BigInt.asIntN(w, v);
}

// truthiness: 1, 0 or -1 (x)
export function truth(a) {
  const known1 = a.v & ~a.x;
  if (known1 !== 0n) return 1;
  if (a.x !== 0n) return -1;
  return 0;
}

export const bit = (t) => (t === 1 ? new Val(1, 1n) : t === 0 ? new Val(1, 0n) : new Val(1, 0n, 1n));

// ---- bitwise ----
export function bAnd(a, b, W) {
  const m = maskOf(W);
  const a1 = a.v & ~a.x, a0 = ~a.v & ~a.x & m, b1 = b.v & ~b.x, b0 = ~b.v & ~b.x & m;
  const k1 = a1 & b1, k0 = (a0 | b0) & m;
  return new Val(W, k1, ~(k1 | k0) & m);
}
export function bOr(a, b, W) {
  const m = maskOf(W);
  const a1 = a.v & ~a.x, a0 = ~a.v & ~a.x & m, b1 = b.v & ~b.x, b0 = ~b.v & ~b.x & m;
  const k1 = (a1 | b1) & m, k0 = a0 & b0;
  return new Val(W, k1, ~(k1 | k0) & m);
}
export function bXor(a, b, W) {
  const x = (a.x | b.x);
  return new Val(W, (a.v ^ b.v) & ~x, x);
}
export function bNot(a, W) {
  const m = maskOf(W);
  return new Val(W, ~a.v & ~a.x & m, a.x);
}

// ---- reductions ----
export function redAnd(a) {
  const m = maskOf(a.w);
  const known0 = ~a.v & ~a.x & m;
  if (known0) return bit(0);
  if (a.x) return bit(-1);
  return bit(a.w > 0 ? 1 : 0);
}
export function redOr(a) {
  if (a.v & ~a.x) return bit(1);
  if (a.x) return bit(-1);
  return bit(0);
}
export function redXor(a) {
  if (a.x) return bit(-1);
  let v = a.v, p = 0n;
  while (v) { p ^= v & 1n; v >>= 1n; }
  return bit(Number(p));
}

// ---- arithmetic (operands already resized to W) ----
function arith(a, b, W, f) {
  if (a.x || b.x) return allX(W);
  const r = f(a.v, b.v);
  if (r === null) return allX(W);
  return new Val(W, BigInt.asUintN(W, r));
}
export const add = (a, b, W) => arith(a, b, W, (x, y) => x + y);
export const sub = (a, b, W) => arith(a, b, W, (x, y) => x - y);
export const mul = (a, b, W) => arith(a, b, W, (x, y) => x * y);
export function div(a, b, W, signed) {
  return arith(a, b, W, (x, y) => {
    if (signed) { x = toSignedBig(x, W); y = toSignedBig(y, W); }
    if (y === 0n) return null;
    return x / y;
  });
}
export function mod(a, b, W, signed) {
  return arith(a, b, W, (x, y) => {
    if (signed) { x = toSignedBig(x, W); y = toSignedBig(y, W); }
    if (y === 0n) return null;
    return x % y;
  });
}
export function pow(a, b, W, signed) {
  return arith(a, b, W, (x, y) => {
    if (signed) { x = toSignedBig(x, W); y = toSignedBig(y, b.w); }
    if (y < 0n) return x === 1n ? 1n : x === -1n ? (y % 2n ? -1n : 1n) : 0n;
    if (y > 4096n) y = 4096n;
    return x ** y;
  });
}
export function neg(a, W) {
  if (a.x) return allX(W);
  return new Val(W, BigInt.asUintN(W, -a.v));
}

// ---- comparisons (operands resized to common width) ----
export function cmpEq(a, b) {
  const x = a.x | b.x;
  if ((a.v & ~x) !== (b.v & ~x)) return bit(0);
  if (x) return bit(-1);
  return bit(1);
}
export const cmpCaseEq = (a, b) => bit(a.v === b.v && a.x === b.x ? 1 : 0);
export function cmpRel(a, b, op, signed) {
  if (a.x || b.x) return bit(-1);
  let x = a.v, y = b.v;
  if (signed) { x = toSignedBig(x, a.w); y = toSignedBig(y, b.w); }
  let r;
  switch (op) {
    case '<': r = x < y; break;
    case '<=': r = x <= y; break;
    case '>': r = x > y; break;
    default: r = x >= y;
  }
  return bit(r ? 1 : 0);
}

// ---- shifts (a resized to W, n self-determined) ----
export function shl(a, n, W) {
  if (n.x) return allX(W);
  const k = n.v > BigInt(W) ? BigInt(W) : n.v;
  return new Val(W, a.v << k, a.x << k);
}
export function shr(a, n, W, arithmetic) {
  if (n.x) return allX(W);
  const k = n.v > BigInt(W) ? BigInt(W) : n.v;
  if (!arithmetic) return new Val(W, a.v >> k, a.x >> k);
  const top = BigInt(W - 1);
  const fill = maskOf(W) & ~(maskOf(W) >> k);
  let v = a.v >> k, x = a.x >> k;
  if ((a.x >> top) & 1n) x |= fill;
  else if ((a.v >> top) & 1n) v |= fill;
  return new Val(W, v, x);
}

// merge for ?: with unknown condition
export function merge(a, b, W) {
  const diff = (a.v ^ b.v) | a.x | b.x;
  return new Val(W, a.v & ~diff, diff);
}

// ---- formatting ----
export function toBin(a) {
  let s = '';
  for (let i = a.w - 1; i >= 0; i--) {
    const b = BigInt(i);
    const xb = (a.x >> b) & 1n, vb = (a.v >> b) & 1n;
    s += xb ? (vb ? 'z' : 'x') : (vb ? '1' : '0');
  }
  return s || '0';
}
function groupFmt(a, bits, digits) {
  const n = Math.max(1, Math.ceil(a.w / bits));
  let s = '';
  for (let i = n - 1; i >= 0; i--) {
    const sh = BigInt(i * bits);
    const width = Math.min(bits, a.w - i * bits);
    const m = maskOf(width);
    const xg = (a.x >> sh) & m, vg = (a.v >> sh) & m;
    if (xg === 0n) s += digits[Number(vg)];
    else if (xg === m) s += (vg === m ? 'z' : 'x');
    else s += ((vg & xg) === xg ? 'Z' : 'X');
  }
  return s;
}
export const toHex = (a) => groupFmt(a, 4, '0123456789abcdef');
export const toOct = (a) => groupFmt(a, 3, '01234567');
export function toDec(a, signed = a.s) {
  if (a.x) return a.x === maskOf(a.w) ? (a.v === maskOf(a.w) ? 'z' : 'x') : 'X';
  return (signed ? toSignedBig(a.v, a.w) : a.v).toString();
}
export function decWidth(w, signed) {
  const max = signed ? (1n << BigInt(Math.max(0, w - 1))) : maskOf(w);
  return max.toString().length + (signed ? 1 : 0);
}
