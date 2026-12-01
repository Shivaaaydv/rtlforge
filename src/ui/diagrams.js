import { esc } from './md.js';

const G = { line: '#027a48', fill: '#ecfdf3', ink: '#0a1f16', muted: '#5d7068', accent: '#12b76a', blue: '#2856c4' };

/** Auto-generated module interface (block) diagram */
export function blockDiagram(ports, name = 'top_module') {
  const ins = ports.filter((p) => p.dir === 'input');
  const outs = ports.filter((p) => p.dir === 'output');
  const rows = Math.max(ins.length, outs.length, 2);
  const pitch = 30;
  const boxH = rows * pitch + 30;
  const labelW = (arr) => Math.max(40, ...arr.map((p) => (p.name.length + (p.w > 1 ? 6 : 0)) * 7.4));
  const lw = labelW(ins), rw = labelW(outs);
  const stub = 46;
  const boxW = Math.max(170, name.length * 8.5 + 40);
  const W = lw + stub + boxW + stub + rw + 20;
  const H = boxH + 34;
  const bx = 10 + lw + stub, by = 22;
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace" font-size="12">`;
  s += `<defs><linearGradient id="bdg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3fcf6"/><stop offset="1" stop-color="#e3f8ea"/></linearGradient></defs>`;
  s += `<rect x="${bx}" y="${by}" width="${boxW}" height="${boxH}" rx="12" fill="url(#bdg)" stroke="${G.line}" stroke-width="1.6"/>`;
  s += `<text x="${bx + boxW / 2}" y="${by + boxH / 2 + 4}" text-anchor="middle" font-weight="700" fill="${G.line}" font-size="13">${esc(name)}</text>`;
  const place = (arr, i) => by + 15 + (boxH - 30) * ((i + 0.5) / arr.length);
  ins.forEach((p, i) => {
    const y = place(ins, i);
    const x1 = bx - stub, x2 = bx;
    s += `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${G.blue}" stroke-width="${p.w > 1 ? 2.6 : 1.6}"/>`;
    s += `<path d="M${x2 - 7} ${y - 4} L${x2} ${y} L${x2 - 7} ${y + 4}" fill="none" stroke="${G.blue}" stroke-width="1.6"/>`;
    if (p.w > 1) s += `<line x1="${x1 + 14}" y1="${y + 6}" x2="${x1 + 22}" y2="${y - 6}" stroke="${G.blue}" stroke-width="1.3"/><text x="${x1 + 18}" y="${y - 9}" text-anchor="middle" font-size="9.5" fill="${G.muted}">${p.w}</text>`;
    s += `<text x="${x1 - 6}" y="${y + 4}" text-anchor="end" fill="${G.ink}">${esc(p.name)}</text>`;
    if (/^clk$|clock/.test(p.name)) s += `<path d="M${bx} ${y - 6} L${bx + 9} ${y} L${bx} ${y + 6}" fill="none" stroke="${G.line}" stroke-width="1.4"/>`;
  });
  outs.forEach((p, i) => {
    const y = place(outs, i);
    const x1 = bx + boxW, x2 = x1 + stub;
    s += `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${G.accent}" stroke-width="${p.w > 1 ? 2.6 : 1.6}"/>`;
    s += `<path d="M${x2 - 7} ${y - 4} L${x2} ${y} L${x2 - 7} ${y + 4}" fill="none" stroke="${G.accent}" stroke-width="1.6"/>`;
    if (p.w > 1) s += `<line x1="${x1 + 20}" y1="${y + 6}" x2="${x1 + 28}" y2="${y - 6}" stroke="${G.accent}" stroke-width="1.3"/><text x="${x1 + 24}" y="${y - 9}" text-anchor="middle" font-size="9.5" fill="${G.muted}">${p.w}</text>`;
    s += `<text x="${x2 + 6}" y="${y + 4}" fill="${G.ink}">${esc(p.name)}</text>`;
  });
  return s + '</svg>';
}

/** Logic gate symbol */
export function gateSymbol(type) {
  const W = 220, H = 110;
  let body = '';
  const st = `fill="${G.fill}" stroke="${G.line}" stroke-width="2"`;
  if (type === 'and') body = `<path d="M70 20 H110 A35 35 0 0 1 110 90 H70 Z" ${st}/>`;
  else if (type === 'or') body = `<path d="M65 20 Q125 20 150 55 Q125 90 65 90 Q85 55 65 20 Z" ${st}/>`;
  else if (type === 'xor') body = `<path d="M72 20 Q132 20 152 55 Q132 90 72 90 Q92 55 72 20 Z" ${st}/><path d="M62 20 Q82 55 62 90" fill="none" stroke="${G.line}" stroke-width="2"/>`;
  else if (type === 'not') body = `<path d="M75 22 L135 55 L75 88 Z" ${st}/><circle cx="141" cy="55" r="6" fill="#fff" stroke="${G.line}" stroke-width="2"/>`;
  const outX = type === 'not' ? 147 : type === 'and' ? 145 : 150;
  const ins = type === 'not' ? [55] : [38, 72];
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace" font-size="12">`;
  ins.forEach((y, i) => {
    s += `<line x1="20" y1="${y}" x2="${type === 'or' || type === 'xor' ? 76 : 75}" y2="${y}" stroke="${G.blue}" stroke-width="2"/>`;
    s += `<text x="12" y="${y + 4}" text-anchor="end" fill="${G.ink}">${type === 'not' ? 'in' : i ? 'b' : 'a'}</text>`;
  });
  s += body;
  s += `<line x1="${outX}" y1="55" x2="200" y2="55" stroke="${G.accent}" stroke-width="2"/><text x="204" y="59" fill="${G.ink}">out</text>`;
  return s.replace('viewBox="0 0 220', 'viewBox="-14 0 248') + '</svg>';
}

export function muxSymbol(n) {
  const H = n === 2 ? 130 : 180;
  let s = `<svg viewBox="0 0 230 ${H + 20}" width="230" height="${H + 20}" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace" font-size="12">`;
  s += `<path d="M85 10 L145 35 L145 ${H - 25} L85 ${H} Z" fill="${G.fill}" stroke="${G.line}" stroke-width="2"/>`;
  for (let i = 0; i < n; i++) {
    const y = 10 + ((H - 10) * (i + 0.5)) / n + 2;
    s += `<line x1="30" y1="${y}" x2="85" y2="${y}" stroke="${G.blue}" stroke-width="2"/><text x="24" y="${y + 4}" text-anchor="end" fill="${G.ink}">${n === 2 ? (i ? 'b' : 'a') : 'd' + i}</text>`;
    s += `<text x="93" y="${y + 4}" fill="${G.muted}" font-size="10">${i}</text>`;
  }
  s += `<line x1="145" y1="${H / 2 + 5}" x2="200" y2="${H / 2 + 5}" stroke="${G.accent}" stroke-width="2.4"/><text x="205" y="${H / 2 + 9}" fill="${G.ink}">y</text>`;
  s += `<line x1="115" y1="${H - 12}" x2="115" y2="${H + 14}" stroke="${G.blue}" stroke-width="2"/><text x="122" y="${H + 14}" fill="${G.ink}">sel</text>`;
  return s + '</svg>';
}

export function dffSymbol() {
  return `<svg viewBox="0 0 240 130" width="240" height="130" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace" font-size="12">
  <rect x="80" y="15" width="80" height="100" rx="8" fill="${G.fill}" stroke="${G.line}" stroke-width="2"/>
  <line x1="30" y1="40" x2="80" y2="40" stroke="${G.blue}" stroke-width="2"/><text x="22" y="44" text-anchor="end" fill="${G.ink}">d</text><text x="88" y="44" fill="${G.line}" font-weight="700">D</text>
  <line x1="30" y1="92" x2="80" y2="92" stroke="${G.blue}" stroke-width="2"/><text x="22" y="96" text-anchor="end" fill="${G.ink}">clk</text>
  <path d="M80 84 L92 92 L80 100" fill="none" stroke="${G.line}" stroke-width="2"/>
  <line x1="160" y1="40" x2="210" y2="40" stroke="${G.accent}" stroke-width="2"/><text x="146" y="44" fill="${G.line}" font-weight="700">Q</text><text x="216" y="44" fill="${G.ink}">q</text>
  </svg>`;
}

/** FSM state diagram, circular layout */
export function fsmDiagram({ states, edges }) {
  const n = states.length;
  const W = 420, H = n <= 3 ? 300 : 340;
  const cx = W / 2, cy = H / 2 + 6, R = n <= 3 ? 100 : 118, r = 30;
  const pos = {};
  states.forEach((s, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / n - (n === 4 ? Math.PI / 4 : 0);
    pos[s] = { x: cx + R * Math.cos(a), y: cy + R * Math.sin(a), a };
  });
  let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace" font-size="11.5">`;
  s += `<defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${G.line}"/></marker></defs>`;
  const pairs = new Set(edges.map(([a, b]) => a + '>' + b));
  for (const [a, b, label] of edges) {
    const A = pos[a], B = pos[b];
    if (a === b) {
      const ox = Math.cos(A.a), oy = Math.sin(A.a);
      const px = A.x + ox * r, py = A.y + oy * r;
      const nx = -oy, ny = ox;
      const c1x = px + ox * 55 + nx * 28, c1y = py + oy * 55 + ny * 28;
      const c2x = px + ox * 55 - nx * 28, c2y = py + oy * 55 - ny * 28;
      const sx = A.x + (ox * Math.cos(0.4) - oy * Math.sin(0.4)) * r, sy = A.y + (oy * Math.cos(0.4) + ox * Math.sin(0.4)) * r;
      const ex = A.x + (ox * Math.cos(-0.4) - oy * Math.sin(-0.4)) * r, ey = A.y + (oy * Math.cos(-0.4) + ox * Math.sin(-0.4)) * r;
      s += `<path d="M${sx} ${sy} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${ex} ${ey}" fill="none" stroke="${G.line}" stroke-width="1.5" marker-end="url(#arr)"/>`;
      s += `<text x="${A.x + ox * (r + 50)}" y="${A.y + oy * (r + 50) + 4}" text-anchor="middle" fill="${G.ink}" font-weight="600">${esc(label)}</text>`;
      continue;
    }
    const dx = B.x - A.x, dy = B.y - A.y, d = Math.hypot(dx, dy);
    const ux = dx / d, uy = dy / d;
    const bend = pairs.has(b + '>' + a) ? 26 : 14;
    const nx = -uy * bend, ny = ux * bend;
    const sx = A.x + ux * r + nx * 0.35, sy = A.y + uy * r + ny * 0.35;
    const ex = B.x - ux * r + nx * 0.35, ey = B.y - uy * r + ny * 0.35;
    const mx = (A.x + B.x) / 2 + nx, my = (A.y + B.y) / 2 + ny;
    s += `<path d="M${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}" fill="none" stroke="${G.line}" stroke-width="1.5" marker-end="url(#arr)"/>`;
    const lx = (A.x + B.x) / 2 + nx * 1.5, ly = (A.y + B.y) / 2 + ny * 1.5;
    s += `<rect x="${lx - label.length * 3.6 - 4}" y="${ly - 9}" width="${label.length * 7.2 + 8}" height="16" rx="5" fill="#fff" stroke="#d1fadf"/>`;
    s += `<text x="${lx}" y="${ly + 3}" text-anchor="middle" fill="${G.ink}" font-weight="600">${esc(label)}</text>`;
  }
  for (const st of states) {
    const p = pos[st];
    const accept = st.includes('/1');
    s += `<circle cx="${p.x}" cy="${p.y}" r="${r}" fill="${accept ? '#d1fadf' : G.fill}" stroke="${G.line}" stroke-width="2"/>`;
    if (accept) s += `<circle cx="${p.x}" cy="${p.y}" r="${r - 5}" fill="none" stroke="${G.line}" stroke-width="1.2"/>`;
    s += `<text x="${p.x}" y="${p.y + 4}" text-anchor="middle" font-weight="700" fill="${G.line}" font-size="${st.length > 4 ? 10 : 12}">${esc(st)}</text>`;
  }
  return s + '</svg>';
}

/** Decorative hero chip die */
export function chipArt() {
  const pins = [];
  for (let i = 0; i < 9; i++) {
    const p = 118 + i * 33;
    pins.push(`<rect x="${p - 6}" y="44" width="12" height="40" rx="3"/>`, `<rect x="${p - 6}" y="436" width="12" height="40" rx="3"/>`, `<rect x="44" y="${p - 6}" width="40" height="12" rx="3"/>`, `<rect x="436" y="${p - 6}" width="40" height="12" rx="3"/>`);
  }
  const traces = [
    'M140 150 H220 V200 H260', 'M380 150 H320 V230 H290', 'M150 370 H230 V320 H262', 'M370 370 H300 V300',
    'M140 260 H200 V240', 'M380 260 H330 V280', 'M260 140 V180', 'M260 380 V330', 'M200 300 H170 V340',
  ];
  return `<svg viewBox="0 0 520 520" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="die" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#05603a"/><stop offset="1" stop-color="#022c1c"/></linearGradient>
    <linearGradient id="core" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#32d583"/><stop offset="1" stop-color="#039855"/></linearGradient>
    <pattern id="grid" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M16 0H0V16" fill="none" stroke="rgba(166,244,197,0.10)" stroke-width="1"/></pattern>
    <filter id="glow"><feGaussianBlur stdDeviation="3" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <g fill="#a6b8ae">${pins.join('')}</g>
  <rect x="84" y="84" width="352" height="352" rx="28" fill="url(#die)"/>
  <rect x="84" y="84" width="352" height="352" rx="28" fill="url(#grid)"/>
  <rect x="98" y="98" width="324" height="324" rx="20" fill="none" stroke="rgba(166,244,197,0.25)" stroke-dasharray="4 6"/>
  <g fill="none" stroke="#6ce9a6" stroke-width="2.2" stroke-linecap="round" opacity="0.9">
    ${traces.map((d, i) => `<path d="${d}" stroke-dasharray="6 200"><animate attributeName="stroke-dashoffset" from="206" to="0" dur="${2.6 + (i % 3) * 0.7}s" repeatCount="indefinite"/></path><path d="${d}" stroke-opacity="0.22"/>`).join('')}
  </g>
  <g fill="#a6f4c5">${[[140,150],[380,150],[150,370],[370,370],[140,260],[380,260],[200,300]].map(([x,y]) => `<circle cx="${x}" cy="${y}" r="4.5"/>`).join('')}</g>
  <rect x="200" y="200" width="120" height="120" rx="16" fill="url(#core)" filter="url(#glow)"/>
  <rect x="214" y="214" width="92" height="92" rx="10" fill="none" stroke="rgba(255,255,255,0.45)"/>
  <text x="260" y="256" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="17" font-weight="800" fill="#fff">RTL</text>
  <text x="260" y="278" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="10" fill="#d1fadf" letter-spacing="2">FORGE</text>
  <g fill="rgba(209,250,223,0.55)" font-family="JetBrains Mono, monospace" font-size="9">
    <text x="112" y="122">U1 · 7nm</text><text x="352" y="414">rev A0</text>
  </g>
  </svg>`;
}

/** Small static waveform for decoration */
export function miniWave() {
  const rows = [
    ['clk', 'M0 14 h12 v-10 h12 v10 h12 v-10 h12 v10 h12 v-10 h12 v10 h12 v-10 h12 v10 h12 v-10 h12 v10 h12 v-10 h12 v10'],
    ['rst', 'M0 4 h36 v10 h120'],
    ['q', null],
  ];
  let s = `<svg viewBox="0 0 230 70" width="100%" xmlns="http://www.w3.org/2000/svg" font-family="JetBrains Mono, monospace" font-size="9">`;
  rows.forEach(([n, d], i) => {
    const y = i * 22 + 2;
    s += `<text x="0" y="${y + 13}" fill="#5d7068">${n}</text>`;
    if (d) s += `<path d="${d}" transform="translate(34 ${y})" fill="none" stroke="${i ? '#2856c4' : '#039855'}" stroke-width="1.6"/>`;
    else {
      const vals = ['0', '1', '2', '3', '4', '5'];
      vals.forEach((v, k) => {
        const x = 34 + 36 + k * 24;
        s += `<path d="M${x} ${y + 9} l3 -5 h18 l3 5 l-3 5 h-18 z" fill="#ecfdf3" stroke="#12b76a" stroke-width="1.2"/><text x="${x + 12}" y="${y + 12}" text-anchor="middle" fill="#027a48" font-weight="700">${v}</text>`;
      });
      s += `<path d="M34 ${y + 9} h36" stroke="#e5484d" stroke-width="1.4" stroke-dasharray="3 2"/>`;
    }
  });
  return s + '</svg>';
}
