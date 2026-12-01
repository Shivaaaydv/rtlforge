// Tiny markdown renderer + Verilog highlighter (safe: escapes all input first)
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const KW = new Set('module endmodule input output inout wire reg logic integer genvar parameter localparam assign always always_comb always_ff initial begin end if else case casez casex endcase default for while repeat forever posedge negedge or and not nand nor xor xnor buf generate endgenerate function endfunction task endtask signed unsigned wait automatic'.split(' '));

export function highlight(code) {
  let out = '';
  const re = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:[^"\\]|\\.)*")|(\$[A-Za-z_][\w$]*)|(`[A-Za-z_]\w*)|(\d*'[sS]?[bBoOdDhH][0-9a-fA-FxXzZ_?]+|\b\d[\d_]*(?:\.\d+)?\b)|([A-Za-z_][\w$]*)|(<=|>=|==|!=|&&|\|\||<<|>>|[{}()[\];,.:?@#=+\-*/%&|^~!<>])/g;
  let last = 0, m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index));
    const t = m[0];
    if (m[1]) out += `<span class="tk-com">${esc(t)}</span>`;
    else if (m[2]) out += `<span class="tk-str">${esc(t)}</span>`;
    else if (m[3] || m[4]) out += `<span class="tk-sys">${esc(t)}</span>`;
    else if (m[5]) out += `<span class="tk-num">${esc(t)}</span>`;
    else if (m[6]) out += KW.has(t) ? `<span class="tk-kw">${t}</span>` : esc(t);
    else out += `<span class="tk-op">${esc(t)}</span>`;
    last = re.lastIndex;
  }
  return out + esc(code.slice(last));
}

function inline(s) {
  // s is raw text; handle code spans first
  const parts = s.split(/(`[^`]+`)/g);
  return parts.map((p) => {
    if (p.startsWith('`') && p.endsWith('`') && p.length > 1) return `<code>${esc(p.slice(1, -1))}</code>`;
    let h = esc(p);
    h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
    h = h.replace(/\[([^\]]+)\]\((https?:[^)\s]+|#[^)\s]*)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    return h;
  }).join('');
}

export function md(src) {
  const lines = String(src).replace(/\r/g, '').split('\n');
  let html = '';
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (/^```/.test(line)) {
      const lang = line.slice(3).trim();
      const buf = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++;
      const code = buf.join('\n');
      html += `<pre><code>${lang === 'verilog' ? highlight(code) : esc(code)}</code></pre>`;
      continue;
    }
    if (/^\s*\|/.test(line)) {
      const rows = [];
      while (i < lines.length && /^\s*\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
      const head = cells(rows[0]);
      const body = rows.slice(2).map(cells);
      html += `<table><thead><tr>${head.map((c) => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${r.map((c) => `<td>${inline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      continue;
    }
    if (/^#{1,4} /.test(line)) {
      const lvl = Math.min(4, line.match(/^#+/)[0].length + 1);
      html += `<h${lvl}>${inline(line.replace(/^#+ /, ''))}</h${lvl}>`;
      i++;
      continue;
    }
    if (/^\s*[-*] /.test(line)) {
      html += '<ul>';
      while (i < lines.length && /^\s*[-*] /.test(lines[i])) html += `<li>${inline(lines[i++].replace(/^\s*[-*] /, ''))}</li>`;
      html += '</ul>';
      continue;
    }
    if (/^\s*\d+\. /.test(line)) {
      html += '<ol>';
      while (i < lines.length && /^\s*\d+\. /.test(lines[i])) html += `<li>${inline(lines[i++].replace(/^\s*\d+\. /, ''))}</li>`;
      html += '</ol>';
      continue;
    }
    if (!line.trim()) { i++; continue; }
    const buf = [];
    while (i < lines.length && lines[i].trim() && !/^(```|#{1,4} |\s*[-*] |\s*\d+\. |\s*\|)/.test(lines[i])) buf.push(lines[i++]);
    html += `<p>${inline(buf.join(' '))}</p>`;
  }
  return html;
}
