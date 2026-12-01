import { createEditor } from '../ui/editor.js';
import { mountWave } from '../ui/wave.js';
import { icon } from '../ui/icons.js';
import { esc } from '../ui/md.js';
import { call } from '../runner.js';
import { toast } from '../ui/fx.js';

export const EXAMPLES = {
  'Counter + testbench': `// A 4-bit counter and a self-checking testbench.
module counter (
  input            clk,
  input            reset,
  output reg [3:0] q
);
  always @(posedge clk)
    if (reset) q <= 4'd0;
    else       q <= q + 4'd1;
endmodule

module tb;
  reg clk = 0, reset = 1;
  wire [3:0] q;

  counter dut (.clk(clk), .reset(reset), .q(q));

  always #5 clk = ~clk;          // 10 ns clock

  initial begin
    $display("time  reset  q");
    $monitor("%4t    %b    %0d", $time, reset, q);
    #12 reset = 0;
    #100;
    if (q == 4'd10) $display("PASS: counted to 10");
    else            $display("FAIL: q = %0d", q);
    $finish;
  end
endmodule
`,
  'FSM: 1011 detector': `module det1011 (input clk, reset, in, output det);
  localparam S0 = 0, S1 = 1, S2 = 2, S3 = 3;
  reg [1:0] state, next;
  always @(posedge clk) state <= reset ? S0 : next;
  always @(*)
    case (state)
      S0: next = in ? S1 : S0;
      S1: next = in ? S1 : S2;
      S2: next = in ? S3 : S0;
      default: next = in ? S1 : S2;
    endcase
  assign det = (state == S3) & in;
endmodule

module tb;
  reg clk = 0, reset = 1, in = 0;
  wire det;
  reg [15:0] pattern = 16'b1011_0110_1101_1000;
  integer i;
  det1011 u (.clk(clk), .reset(reset), .in(in), .det(det));
  always #5 clk = ~clk;
  initial begin
    @(negedge clk) reset = 0;
    for (i = 15; i >= 0; i = i - 1) begin
      in = pattern[i];
      @(negedge clk);
      if (det) $display("detected 1011 ending at bit %0d (t=%0t)", i, $time);
    end
    $finish;
  end
endmodule
`,
  'Blocking vs non-blocking': `// Why flip-flops need <= : compare the two shift registers.
module tb;
  reg clk = 0;
  reg a1, b1, c1;   // non-blocking chain
  reg a2, b2, c2;   // blocking chain (broken!)
  reg d = 1;

  always #5 clk = ~clk;

  always @(posedge clk) begin
    a1 <= d; b1 <= a1; c1 <= b1;
  end
  always @(posedge clk) begin
    a2 = d;  b2 = a2;  c2 = b2;   // collapses into one flop
  end

  initial begin
    {a1,b1,c1,a2,b2,c2} = 0;
    repeat (4) begin
      @(posedge clk); #1;
      $display("t=%0t  non-blocking: %b%b%b   blocking: %b%b%b", $time, a1, b1, c1, a2, b2, c2);
    end
    $finish;
  end
endmodule
`,
  'Parameterized adder (generate)': `module full_adder (input a, b, cin, output s, cout);
  assign {cout, s} = a + b + cin;
endmodule

module rca #(parameter N = 8) (input [N-1:0] a, b, output [N-1:0] sum, output cout);
  wire [N:0] c;
  assign c[0] = 1'b0;
  genvar i;
  generate
    for (i = 0; i < N; i = i + 1) begin : stage
      full_adder fa (.a(a[i]), .b(b[i]), .cin(c[i]), .s(sum[i]), .cout(c[i+1]));
    end
  endgenerate
  assign cout = c[N];
endmodule

module tb;
  reg  [7:0] a, b;
  wire [7:0] s;
  wire co;
  integer k, errors = 0;
  rca #(.N(8)) dut (.a(a), .b(b), .sum(s), .cout(co));
  initial begin
    for (k = 0; k < 200; k = k + 1) begin
      a = $random; b = $random; #1;
      if ({co, s} !== a + b) begin
        errors = errors + 1;
        $display("ERROR %0d + %0d -> %0d", a, b, {co, s});
      end
    end
    $display("200 random tests done, %0d errors", errors);
    $finish;
  end
endmodule
`,
  'Synchronous FIFO': `module fifo #(parameter DW = 8, DEPTH = 4) (
  input clk, reset, wr, rd,
  input  [DW-1:0] din,
  output reg [DW-1:0] dout,
  output full, empty
);
  reg [DW-1:0] mem [0:DEPTH-1];
  reg [$clog2(DEPTH):0] wp, rp;
  assign empty = (wp == rp);
  assign full  = (wp[$clog2(DEPTH)-1:0] == rp[$clog2(DEPTH)-1:0]) && (wp[$clog2(DEPTH)] != rp[$clog2(DEPTH)]);
  always @(posedge clk)
    if (reset) begin wp <= 0; rp <= 0; end
    else begin
      if (wr && !full)  begin mem[wp[$clog2(DEPTH)-1:0]] <= din; wp <= wp + 1; end
      if (rd && !empty) begin dout <= mem[rp[$clog2(DEPTH)-1:0]]; rp <= rp + 1; end
    end
endmodule

module tb;
  reg clk = 0, reset = 1, wr = 0, rd = 0;
  reg [7:0] din = 0;
  wire [7:0] dout;
  wire full, empty;
  fifo #(.DEPTH(4)) f (.clk(clk), .reset(reset), .wr(wr), .rd(rd), .din(din), .dout(dout), .full(full), .empty(empty));
  always #5 clk = ~clk;
  initial begin
    #12 reset = 0;
    repeat (6) begin @(negedge clk); wr = 1; din = din + 8'h11; end
    @(negedge clk) wr = 0;
    $display("full=%b after writing 6 items into a 4-deep FIFO", full);
    repeat (5) begin @(negedge clk); rd = 1; end
    @(negedge clk) rd = 0;
    $display("empty=%b, last read = %h", empty, dout);
    #20 $finish;
  end
endmodule
`,
  'Blank': `module tb;
  initial begin
    $display("Hello, silicon!");
  end
endmodule
`,
};

const enc = (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dec = (s) => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));

export function renderPlayground(app) {
  let code = null;
  const m = location.hash.match(/[?&]code=([^&]+)/);
  if (m) { try { code = dec(m[1]); } catch { /* bad link */ } }
  if (!code) { try { code = localStorage.getItem('rtlforge.playground'); } catch { /* ignore */ } }
  if (!code) code = EXAMPLES['Counter + testbench'];

  app.innerHTML = `
  <div class="pg" id="pg">
    <div class="ed-wrap">
      <div class="ed-bar">
        <span class="file"><i></i>playground.v</span>
        <select class="sel" id="ex" title="Load an example"><option value="">Examples…</option>${Object.keys(EXAMPLES).map((k) => `<option>${esc(k)}</option>`).join('')}</select>
        <span class="spacer"></span>
        <button class="btn btn-ghost btn-sm" id="share" title="Copy a shareable link">${icon('share', 14)} Share</button>
        <button class="btn btn-primary btn-sm" id="run">${icon('play', 14)} Run <span class="kbd">${/Mac/.test(navigator.platform) ? '⌘' : 'Ctrl'}↵</span></button>
      </div>
      <div class="editor" id="editor"></div>
    </div>
    <div class="gutter" id="gx"></div>
    <div class="res right" style="display:flex;flex-direction:column">
      <div class="tabs" id="tabs">
        <button data-t="console" class="on">${icon('terminal', 15)} Console</button>
        <button data-t="wave">${icon('wave', 15)} Waveform</button>
      </div>
      <div class="res-body" id="body" style="padding:0"></div>
    </div>
  </div>`;
  const $ = (s) => app.querySelector(s);
  let tab = 'console', last = null, selected = null, waveCtl = null, running = false;
  const ed = createEditor($('#editor'), code, {
    onChange: (c) => { try { localStorage.setItem('rtlforge.playground', c); } catch { /* ignore */ } },
    onRun: () => run(),
  });
  $('#ex').addEventListener('change', (e) => {
    const k = e.target.value;
    if (k && EXAMPLES[k]) { ed.set(EXAMPLES[k]); run(); }
    e.target.value = '';
  });
  $('#share').addEventListener('click', () => {
    const url = `${location.origin}${location.pathname}#/playground?code=${enc(ed.get())}`;
    navigator.clipboard?.writeText(url).then(() => toast(`${icon('check', 16)} Share link copied`), () => prompt('Copy this link:', url));
  });
  $('#run').addEventListener('click', () => run());
  $('#tabs').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    tab = b.dataset.t;
    $('#tabs').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    draw();
  });

  function draw() {
    waveCtl?.destroy?.();
    waveCtl = null;
    const body = $('#body');
    if (running) { body.innerHTML = `<div class="empty"><div><div class="spinner dark" style="margin:0 auto 12px;width:28px;height:28px"></div>Simulating…</div></div>`; return; }
    if (!last) { body.innerHTML = `<div class="empty"><div><div class="ic">${icon('terminal', 22)}</div><b style="color:var(--ink)">Free-form simulation</b><br/>Write any modules plus a testbench, then press <b>Run</b>.<br/>The top module is detected automatically.</div></div>`; return; }
    const r = last;
    if (tab === 'console') {
      const head = r.ok
        ? `<div style="padding:10px 16px;border-bottom:1px solid var(--line);font-size:12.5px;color:var(--muted);display:flex;gap:16px;flex-wrap:wrap"><span>top: <b class="mono" style="color:var(--ink)">${esc(r.top)}</b></span><span>ended at t = <b class="mono" style="color:var(--ink)">${r.time}</b> (${r.stopReason === 'finish' ? '$finish' : r.stopReason === 'maxtime' ? 'time limit' : 'no more events'})</span><span>${r.ms?.toFixed(1)} ms</span></div>`
        : '';
      const lines = [
        ...(r.errors || []).map((e) => `<div class="e" data-line="${e.line}" style="cursor:pointer">✖ ${e.line ? `line ${e.line}: ` : ''}${esc(e.msg)}</div>`),
        ...(r.warnings || []).map((w) => `<div class="w">⚠ ${w.line ? `line ${w.line}: ` : ''}${esc(w.msg)}</div>`),
        ...(r.output || []).map((o) => `<div class="${o.kind === 'err' ? 'e' : ''}"><span class="t">${String(o.t).padStart(5)}</span>${esc(o.text)}</div>`),
      ];
      body.innerHTML = head + `<div class="console" style="padding:14px 16px">${lines.join('') || '<span class="muted">(no output — add $display calls to your testbench)</span>'}</div>`;
      body.querySelectorAll('[data-line]').forEach((el) => el.addEventListener('click', () => ed.goto(+el.dataset.line)));
      return;
    }
    const sigs = r.signals || [];
    if (!sigs.length) { body.innerHTML = `<div class="empty">No signals recorded.</div>`; return; }
    if (!selected || !sigs.some((s) => selected.has(s.name))) {
      const topLevel = sigs.filter((s) => !s.scope);
      selected = new Set((topLevel.length ? topLevel : sigs).slice(0, 14).map((s) => s.name));
    }
    body.innerHTML = `<div class="sigpick">${sigs.map((s) => `<label class="${selected.has(s.name) ? 'on' : ''}"><input type="checkbox" value="${esc(s.name)}" ${selected.has(s.name) ? 'checked' : ''}/>${esc(s.name)}${s.w > 1 ? `<span class="muted">[${s.w - 1}:0]</span>` : ''}</label>`).join('')}</div><div id="wv" style="padding:12px"></div>`;
    body.querySelector('.sigpick').addEventListener('change', (e) => {
      const v = e.target.value;
      e.target.checked ? selected.add(v) : selected.delete(v);
      draw();
    });
    const trace = sigs.filter((s) => selected.has(s.name)).map((s) => ({ name: s.name, label: s.name, w: s.w, wave: s.wave, kind: /(^|\.)clk$|clock/.test(s.name) ? 'clk' : 'sig' }));
    waveCtl = mountWave(body.querySelector('#wv'), { trace, t1: 0, t2: Math.max(r.time, 10), samples: [] });
  }

  async function run() {
    if (running) return;
    running = true;
    draw();
    try {
      last = await call('sim', { code: ed.get(), maxTime: 1_000_000 });
    } catch (e) {
      last = { ok: false, errors: [{ msg: e.message, line: 0 }], output: [], warnings: [] };
    }
    running = false;
    ed.markErrors((last.errors || []).filter((e) => e.line).map((e) => e.line));
    draw();
  }

  // resize
  const pg = $('#pg');
  $('#gx').addEventListener('pointerdown', (e) => {
    const rect = pg.getBoundingClientRect();
    const move = (ev) => { const x = Math.min(Math.max(ev.clientX - rect.left, 320), rect.width - 320); pg.style.gridTemplateColumns = `${x}px 6px 1fr`; waveCtl?.redraw(); };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  });
  draw();
  run();
  return () => { waveCtl?.destroy?.(); ed.view.destroy(); };
}
