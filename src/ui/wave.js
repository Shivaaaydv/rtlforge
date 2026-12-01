import { toHex, toBin, toDec } from '../engine/value.js';
import { icon } from './icons.js';

const C = {
  grid: '#eef3f0', axis: '#8a9a93', text: '#0a1f16', muted: '#5d7068',
  clk: '#05603a', in: '#2856c4', ref: '#039855', dut: '#039855', bad: '#e5484d', x: '#e5484d', z: '#d98b06',
  busFill: { in: '#eef4ff', ref: '#ecfdf3', dut: '#ecfdf3', clk: '#ecfdf3', sig: '#ecfdf3' },
};

function valueAt(wave, t) {
  let lo = 0, hi = wave.length - 1, r = 0;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (wave[m][0] <= t) { r = m; lo = m + 1; } else hi = m - 1;
  }
  return wave[r] ? wave[r][1] : null;
}

function fmt(v, radix) {
  if (!v) return '';
  if (v.x) {
    const full = (1n << BigInt(v.w)) - 1n;
    if (v.x === full) return v.v === full ? 'z' : 'x';
  }
  if (v.w === 1) return toBin(v);
  if (radix === 'bin') return toBin(v);
  if (radix === 'dec') return toDec(v, false);
  return toHex(v);
}

/**
 * opts: { trace: [{label,name,w,wave,kind}], t1, t2, samples, period, radix }
 */
export function mountWave(host, opts) {
  host.innerHTML = '';
  const root = document.createElement('div');
  root.className = 'wave';
  const tools = document.createElement('div');
  tools.className = 'wave-tools';
  tools.innerHTML = `
    <button class="icon-btn" data-a="in" title="Zoom in">${icon('zoomin', 16)}</button>
    <button class="icon-btn" data-a="out" title="Zoom out">${icon('zoomout', 16)}</button>
    <button class="icon-btn" data-a="fit" title="Fit">${icon('fit', 16)}</button>
    <div class="seg" style="margin-left:6px">
      <button data-r="hex" class="on">HEX</button><button data-r="dec">DEC</button><button data-r="bin">BIN</button>
    </div>
    <span class="spacer"></span>
    <span class="legend">${opts.legend ?? ''}</span>
    <span class="tcur mono" style="min-width:70px;text-align:right"></span>`;
  const canvas = document.createElement('canvas');
  root.append(tools, canvas);
  host.append(root);
  const ctx = canvas.getContext('2d');
  const tcur = tools.querySelector('.tcur');

  const trace = opts.trace;
  const fullT1 = opts.t1 ?? 0;
  const fullT2 = Math.max(opts.t2 ?? 1, fullT1 + 1);
  let v1 = fullT1, v2 = fullT2;
  let radix = opts.radix || 'hex';
  let cursor = null;
  const rowH = 30, topPad = 26, axisH = 0;
  const labelW = Math.min(210, Math.max(90, ...trace.map((t) => (t.label || t.name).length * 7.6 + 30)));
  const badTimes = (opts.samples || []).filter((s) => s.bad);

  // per-output mismatch lookup for colouring dut rows
  const badByOut = {};
  for (const s of opts.samples || []) for (const [k, b] of Object.entries(s.outs || {})) if (b) (badByOut[k] ||= []).push(s.t);

  function size() {
    const w = Math.max(320, root.clientWidth);
    const h = topPad + trace.length * rowH + 10 + axisH;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { w, h };
  }

  function draw() {
    const { w, h } = size();
    const plotX = labelW, plotW = w - labelW - 8;
    const X = (t) => plotX + ((t - v1) / (v2 - v1)) * plotW;
    ctx.clearRect(0, 0, w, h);
    ctx.font = '12px "JetBrains Mono", monospace';
    ctx.textBaseline = 'middle';

    // time grid
    const span = v2 - v1;
    const target = plotW / 90;
    const raw = span / Math.max(1, target);
    const mag = 10 ** Math.floor(Math.log10(Math.max(raw, 1e-9)));
    const step = [1, 2, 5, 10].map((k) => k * mag).find((k) => k >= raw) || raw;
    ctx.fillStyle = '#fbfdfc';
    ctx.fillRect(plotX, 0, plotW + 8, h);
    for (let t = Math.ceil(v1 / step) * step; t <= v2; t += step) {
      const x = Math.round(X(t)) + 0.5;
      ctx.strokeStyle = C.grid; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, topPad - 6); ctx.lineTo(x, h); ctx.stroke();
      ctx.fillStyle = C.axis; ctx.font = '10.5px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(Math.round(t * 100) / 100), x, 10);
    }
    // mismatch bands
    for (const s of badTimes) {
      if (s.t < v1 || s.t > v2) continue;
      const x = X(s.t);
      const pw = Math.max(4, ((opts.period || 10) / (v2 - v1)) * plotW * 0.18);
      ctx.fillStyle = 'rgba(229,72,77,0.10)';
      ctx.fillRect(x - pw / 2, topPad - 4, pw, h - topPad);
      ctx.fillStyle = C.bad;
      ctx.beginPath(); ctx.moveTo(x - 5, topPad - 8); ctx.lineTo(x + 5, topPad - 8); ctx.lineTo(x, topPad - 2); ctx.fill();
    }

    trace.forEach((tr, i) => {
      const y0 = topPad + i * rowH;
      const mid = y0 + rowH / 2;
      const hi = y0 + 7, lo = y0 + rowH - 7;
      // label
      ctx.textAlign = 'left';
      ctx.font = '600 12px "JetBrains Mono", monospace';
      const kindCol = tr.kind === 'in' ? C.in : tr.kind === 'clk' ? C.clk : tr.kind === 'dut' ? (badByOut[tr.name] ? C.bad : C.ref) : C.ref;
      ctx.fillStyle = kindCol;
      ctx.fillRect(10, mid - 7, 3, 14);
      ctx.fillStyle = C.text;
      let lab = tr.label || tr.name;
      const maxChars = Math.floor((labelW - 30) / 7.4);
      if (lab.length > maxChars) lab = '…' + lab.slice(-(maxChars - 1));
      ctx.fillText(lab, 20, mid - (cursor !== null ? 5 : 0));
      if (cursor !== null) {
        ctx.font = '11px "JetBrains Mono", monospace';
        ctx.fillStyle = C.muted;
        ctx.fillText('= ' + fmt(valueAt(tr.wave, cursor), radix), 20, mid + 8);
      }
      ctx.strokeStyle = C.grid;
      ctx.beginPath(); ctx.moveTo(0, y0 + rowH + 0.5); ctx.lineTo(w, y0 + rowH + 0.5); ctx.stroke();

      // segments in view
      const wv = tr.wave;
      if (!wv || !wv.length) return;
      let k = 0;
      { let lo2 = 0, hi2 = wv.length - 1; while (lo2 <= hi2) { const m = (lo2 + hi2) >> 1; if (wv[m][0] <= v1) { k = m; lo2 = m + 1; } else hi2 = m - 1; } }
      const bads = tr.kind === 'dut' ? badByOut[tr.name] || [] : [];
      const isBadAt = (ta, tb) => bads.some((t) => t >= ta && t < tb);
      let prevY = null;
      for (; k < wv.length; k++) {
        const [t, v] = wv[k];
        const tn = k + 1 < wv.length ? wv[k + 1][0] : Math.max(v2, opts.t2 ?? v2);
        if (t > v2) break;
        const xa = Math.max(plotX, X(t)), xb = Math.min(plotX + plotW, X(Math.min(tn, v2)));
        if (xb < plotX) continue;
        const bad = isBadAt(t, tn);
        const col = bad ? C.bad : kindCol;
        const full = (1n << BigInt(v.w)) - 1n;
        const isX = v.x !== 0n && v.x !== undefined;
        if (tr.w === 1) {
          if (isX) {
            const z = v.v & v.x;
            ctx.fillStyle = z ? 'rgba(217,139,6,0.12)' : 'rgba(229,72,77,0.12)';
            ctx.fillRect(xa, hi, xb - xa, lo - hi);
            ctx.strokeStyle = z ? C.z : C.x; ctx.lineWidth = 1.4;
            ctx.beginPath(); ctx.moveTo(xa, mid); ctx.lineTo(xb, mid); ctx.stroke();
            prevY = null;
            continue;
          }
          const y = v.v & 1n ? hi : lo;
          ctx.strokeStyle = col; ctx.lineWidth = 1.8;
          ctx.beginPath();
          if (prevY !== null && prevY !== y) { ctx.moveTo(xa, prevY); ctx.lineTo(xa, y); } else ctx.moveTo(xa, y);
          ctx.lineTo(xb, y);
          ctx.stroke();
          if (y === hi && tr.kind !== 'clk') { ctx.fillStyle = bad ? 'rgba(229,72,77,0.08)' : tr.kind === 'in' ? 'rgba(40,86,196,0.06)' : 'rgba(18,183,106,0.08)'; ctx.fillRect(xa, hi, xb - xa, lo - hi); }
          prevY = y;
        } else {
          const e = Math.min(4, (xb - xa) / 2);
          ctx.beginPath();
          ctx.moveTo(xa, mid); ctx.lineTo(xa + e, hi); ctx.lineTo(xb - e, hi); ctx.lineTo(xb, mid); ctx.lineTo(xb - e, lo); ctx.lineTo(xa + e, lo); ctx.closePath();
          ctx.fillStyle = isX ? 'rgba(229,72,77,0.10)' : bad ? '#fff1f1' : C.busFill[tr.kind] || '#ecfdf3';
          ctx.fill();
          ctx.strokeStyle = isX ? C.x : col; ctx.lineWidth = 1.3; ctx.stroke();
          const label = fmt(v, radix);
          const room = xb - xa - 2 * e - 4;
          if (room > 10) {
            ctx.font = '600 11px "JetBrains Mono", monospace';
            let s = label;
            const cw = 6.8;
            if (s.length * cw > room) s = s.slice(0, Math.max(1, Math.floor(room / cw) - 1)) + '…';
            ctx.fillStyle = isX ? C.x : bad ? C.bad : tr.kind === 'in' ? '#1d3f8f' : '#05603a';
            ctx.textAlign = 'center';
            ctx.fillText(s, (xa + xb) / 2, mid + 0.5);
          }
        }
      }
    });

    // label divider
    ctx.strokeStyle = '#e3ece6'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(labelW - 0.5, 0); ctx.lineTo(labelW - 0.5, h); ctx.stroke();

    if (cursor !== null && cursor >= v1 && cursor <= v2) {
      const x = Math.round(X(cursor)) + 0.5;
      ctx.strokeStyle = '#027a48'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(x, topPad - 6); ctx.lineTo(x, h); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  const tAt = (clientX) => {
    const r = canvas.getBoundingClientRect();
    const plotW = r.width - labelW - 8;
    const x = clientX - r.left - labelW;
    if (x < 0) return null;
    return v1 + (x / plotW) * (v2 - v1);
  };
  const zoom = (f, at) => {
    const c = at ?? (v1 + v2) / 2;
    let n1 = c - (c - v1) * f, n2 = c + (v2 - c) * f;
    if (n2 - n1 < 2) return;
    if (n1 < fullT1) { n2 += fullT1 - n1; n1 = fullT1; }
    if (n2 > fullT2) { n1 -= n2 - fullT2; n2 = fullT2; }
    v1 = Math.max(fullT1, n1); v2 = Math.min(fullT2, n2);
    draw();
  };
  tools.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.a === 'in') zoom(0.5);
    if (b.dataset.a === 'out') zoom(2);
    if (b.dataset.a === 'fit') { v1 = fullT1; v2 = fullT2; draw(); }
    if (b.dataset.r) {
      radix = b.dataset.r;
      tools.querySelectorAll('[data-r]').forEach((x) => x.classList.toggle('on', x === b));
      draw();
    }
  });
  let drag = null;
  canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, v1, v2 }; canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('pointermove', (e) => {
    if (drag && Math.abs(e.clientX - drag.x) > 3) {
      const r = canvas.getBoundingClientRect();
      const dt = ((e.clientX - drag.x) / (r.width - labelW - 8)) * (drag.v2 - drag.v1);
      let n1 = drag.v1 - dt, n2 = drag.v2 - dt;
      if (n1 < fullT1) { n2 += fullT1 - n1; n1 = fullT1; }
      if (n2 > fullT2) { n1 -= n2 - fullT2; n2 = fullT2; }
      v1 = n1; v2 = n2;
    }
    const t = tAt(e.clientX);
    cursor = t === null ? null : Math.round(t * 100) / 100;
    tcur.textContent = cursor === null ? '' : `t = ${cursor.toFixed(cursor % 1 ? 1 : 0)}`;
    draw();
  });
  canvas.addEventListener('pointerleave', () => { cursor = null; tcur.textContent = ''; draw(); });
  canvas.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) { e.preventDefault(); zoom(e.deltaY > 0 ? 1.25 : 0.8, tAt(e.clientX) ?? undefined); }
    else if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && v2 - v1 < fullT2 - fullT1) {
      e.preventDefault();
      const dt = (e.deltaX / canvas.clientWidth) * (v2 - v1);
      const n1 = Math.min(Math.max(fullT1, v1 + dt), fullT2 - (v2 - v1));
      v2 = n1 + (v2 - v1); v1 = n1; draw();
    }
  }, { passive: false });

  const ro = new ResizeObserver(() => draw());
  ro.observe(root);
  draw();
  return { redraw: draw, destroy: () => ro.disconnect() };
}
