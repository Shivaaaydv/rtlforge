// Verilog lexer with simple `define support.
export class VerilogError extends Error {
  constructor(msg, line, col, kind = 'error', src = null) {
    super(msg);
    this.line = line;
    this.col = col;
    this.kind = kind;
    this.src = src;
  }
}

const KEYWORDS = new Set(`module endmodule input output inout wire reg logic integer genvar parameter localparam
assign always always_comb always_ff always_latch initial begin end if else case casez casex endcase default for while repeat forever
posedge negedge or and not nand nor xor xnor buf generate endgenerate function endfunction task endtask signed unsigned
wait disable tri supply0 supply1 automatic real time`.split(/\s+/));

const OPS = ['<<<', '>>>', '===', '!==', '**', '==', '!=', '<=', '>=', '&&', '||', '<<', '>>', '~&', '~|', '~^', '^~', '+:', '-:', '->',
  '+', '-', '*', '/', '%', '<', '>', '!', '~', '&', '|', '^', '?', ':', ';', ',', '.', '(', ')', '[', ']', '{', '}', '#', '@', '=', "'"];

export function tokenize(src) {
  const toks = [];
  const defines = new Map();
  let i = 0, line = 1, col = 1;
  const n = src.length;
  const adv = (k) => {
    for (let j = 0; j < k; j++) {
      if (src[i] === '\n') { line++; col = 1; } else col++;
      i++;
    }
  };
  const push = (t, v, l, c, extra) => toks.push(Object.assign({ t, v, line: l, col: c }, extra));

  while (i < n) {
    const ch = src[i];
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') { adv(1); continue; }
    if (ch === '/' && src[i + 1] === '/') { while (i < n && src[i] !== '\n') adv(1); continue; }
    if (ch === '/' && src[i + 1] === '*') {
      const l = line, c = col;
      adv(2);
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) adv(1);
      if (i >= n) throw new VerilogError('Unterminated block comment', l, c);
      adv(2);
      continue;
    }
    const l = line, c = col;
    if (ch === '`') {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_]/.test(src[j])) j++;
      const name = src.slice(i + 1, j);
      if (name === 'define') {
        let e = j;
        while (e < n && src[e] !== '\n') e++;
        const body = src.slice(j, e).trim();
        const m = body.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*(.*)$/);
        if (m) defines.set(m[1], tokenize(m[2].replace(/\/\/.*$/, '')).filter((t) => t.t !== 'eof'));
        adv(e - i);
        continue;
      }
      if (['timescale', 'include', 'default_nettype', 'resetall', 'celldefine', 'endcelldefine', 'ifdef', 'ifndef', 'endif', 'else', 'undef'].includes(name)) {
        let e = j;
        while (e < n && src[e] !== '\n') e++;
        adv(e - i);
        continue;
      }
      if (defines.has(name)) {
        for (const t of defines.get(name)) toks.push({ ...t, line: l, col: c });
        adv(j - i);
        continue;
      }
      throw new VerilogError(`Unknown compiler directive \`${name}`, l, c);
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++;
      const w = src.slice(i, j);
      adv(j - i);
      push(KEYWORDS.has(w) ? 'kw' : 'id', w, l, c);
      continue;
    }
    if (ch === '\\') { // escaped identifier
      let j = i + 1;
      while (j < n && !/\s/.test(src[j])) j++;
      const w = src.slice(i + 1, j);
      adv(j - i);
      push('id', w, l, c);
      continue;
    }
    if (ch === '$') {
      let j = i + 1;
      while (j < n && /[A-Za-z0-9_$]/.test(src[j])) j++;
      const w = src.slice(i, j);
      adv(j - i);
      push('sys', w, l, c);
      continue;
    }
    if (ch === '"') {
      let j = i + 1, s = '';
      while (j < n && src[j] !== '"') {
        if (src[j] === '\n') throw new VerilogError('Unterminated string', l, c);
        if (src[j] === '\\') {
          const e = src[j + 1];
          s += e === 'n' ? '\n' : e === 't' ? '\t' : e === '"' ? '"' : e === '\\' ? '\\' : e;
          j += 2;
        } else s += src[j++];
      }
      adv(j + 1 - i);
      push('str', s, l, c);
      continue;
    }
    // numbers: [size]'[s]base digits  | decimal | real
    if (/[0-9]/.test(ch) || (ch === "'" && /[sSbBoOdDhH]/.test(src[i + 1] || ''))) {
      let j = i;
      let size = null;
      if (/[0-9]/.test(ch)) {
        while (j < n && /[0-9_]/.test(src[j])) j++;
        const dec = src.slice(i, j).replace(/_/g, '');
        // look ahead for base (allow spaces)
        let k = j;
        while (k < n && (src[k] === ' ' || src[k] === '\t')) k++;
        if (src[k] === "'" && /[sSbBoOdDhH]/.test(src[k + 1] || '')) {
          size = parseInt(dec, 10);
          j = k;
        } else {
          if (src[j] === '.' && /[0-9]/.test(src[j + 1] || '')) {
            j++;
            while (j < n && /[0-9_]/.test(src[j])) j++;
            if (/[eE]/.test(src[j] || '')) { j++; if (/[+-]/.test(src[j])) j++; while (j < n && /[0-9]/.test(src[j])) j++; }
            const txt = src.slice(i, j).replace(/_/g, '');
            adv(j - i);
            push('real', parseFloat(txt), l, c);
            continue;
          }
          adv(j - i);
          push('num', null, l, c, { size: null, base: 'd', digits: dec, signed: true });
          continue;
        }
      }
      // at quote
      j++;
      let signed = false;
      if (/[sS]/.test(src[j])) { signed = true; j++; }
      const base = src[j].toLowerCase();
      j++;
      while (j < n && (src[j] === ' ' || src[j] === '\t')) j++;
      const ds = j;
      while (j < n && /[0-9a-fA-FxXzZ?_]/.test(src[j])) j++;
      const digits = src.slice(ds, j).replace(/_/g, '');
      if (!digits) throw new VerilogError('Malformed number literal', l, c);
      adv(j - i);
      push('num', null, l, c, { size, base, digits, signed });
      continue;
    }
    let op = null;
    for (const o of OPS) if (src.startsWith(o, i)) { op = o; break; }
    if (!op) throw new VerilogError(`Unexpected character '${ch}'`, l, c);
    adv(op.length);
    push('op', op, l, c);
  }
  toks.push({ t: 'eof', v: '<end of file>', line, col });
  return toks;
}
