import { PROBLEMS, TRACKS, problemsOf, byId } from '../data/index.js';
import { trackProgress, nextUnsolved, getState } from '../store.js';
import { icon } from '../ui/icons.js';
import { chipArt, miniWave } from '../ui/diagrams.js';
import { highlight } from '../ui/md.js';

const HERO_CODE = `module counter (
  input            clk, reset,
  output reg [3:0] q
);
  always @(posedge clk)
    if (reset) q <= 4'd0;
    else       q <= q + 4'd1;
endmodule`;

const MOCK_CODE = `module top_module (
  input  clk, reset, in,
  output det
);
  reg [1:0] state, next;
  always @(posedge clk)
    state <= reset ? S0 : next;

  always @(*)
    case (state)
      S0: next = in ? S1 : S0;
      S1: next = in ? S1 : S2;
      ...`;

export function renderHome(app) {
  const solved = Object.keys(getState().solved).length;
  const next = nextUnsolved();
  const featured = ['uart-tx', 'sync-fifo', 'rr-arbiter', 'seq-1011', 'riscv-imm', 'alu8', 'lfsr8', 'debounce'].map((id) => byId.get(id));
  app.innerHTML = `
  <section class="hero">
    <div class="hero-glow"></div>
    <div class="container hero-grid">
      <div>
        <span class="eyebrow"><span class="dot"></span> Free · In-browser Verilog simulator</span>
        <h1>Forge real <span class="grad-text">RTL&nbsp;skills</span>, one circuit at a time.</h1>
        <p class="lead">${PROBLEMS.length} hands-on VLSI design problems — from logic gates to UART, FIFOs and arbiters. Write Verilog, simulate instantly in your browser, debug with waveforms, and track every step of your progress.</p>
        <div class="hero-ctas">
          <a class="btn btn-primary" href="problem.html?id=${next.id}">${solved ? 'Continue practising' : 'Start your first problem'} ${icon('arrow', 18)}</a>
          <a class="btn btn-ghost" href="playground.html">${icon('terminal', 18)} Open playground</a>
        </div>
        <p class="newhere">New here? <a href="guide.html">Read the 2-minute guide →</a></p>
        <div class="hero-proof">
          <div><b>${PROBLEMS.length}</b><span>real design problems</span></div>
          <div><b>${TRACKS.length}</b><span>structured tracks</span></div>
          <div><b>0 ms</b><span>setup — runs in browser</span></div>
        </div>
      </div>
      <div class="hero-visual" aria-hidden="true">
        <div class="chip-art">${chipArt()}</div>
        <div class="float-card code-card">
          <div class="dots"><i></i><i></i><i></i></div>
          <pre style="margin:0">${highlight(HERO_CODE)}</pre>
        </div>
        <div class="float-card wave-card">
          <div class="t"><span>waveform · counter</span><span style="color:var(--g600)">● live</span></div>
          ${miniWave()}
        </div>
        <div class="float-card pass-card"><span class="ok">${icon('check', 16, 3)}</span> 400 / 400 tests passed</div>
      </div>
    </div>
  </section>

  <div class="container logos">
    <span>Concepts you'll master:</span>
    ${['always @(posedge clk)', 'non-blocking <=', 'FSM design', 'CDC sync', 'FIFO', 'UART 8N1', 'LFSR', 'RISC-V decode'].map((x) => `<span class="pill">${x}</span>`).join('')}
  </div>

  <section class="block">
    <div class="container">
      <div class="sec-head">
        <span class="eyebrow">How it works</span>
        <h2>From concept to verified silicon logic</h2>
        <p>Every problem is a small, real design task — with the theory, an interface diagram, and an automated testbench that compares your RTL to a golden reference model.</p>
      </div>
      <div class="steps">
        <div class="step"><div class="ico">${icon('book', 22)}</div><h3>Understand</h3><p>Short concept notes, block diagrams, truth tables and expected waveforms explain <em>why</em>, not just what.</p></div>
        <div class="step"><div class="ico">${icon('code', 22)}</div><h3>Write RTL</h3><p>A proper code editor with Verilog highlighting, autocomplete, snippets and auto-saved drafts.</p></div>
        <div class="step"><div class="ico">${icon('wave', 22)}</div><h3>Simulate & debug</h3><p>Hundreds of test vectors run instantly. Mismatches are highlighted on a zoomable waveform.</p></div>
        <div class="step"><div class="ico">${icon('chart', 22)}</div><h3>Track progress</h3><p>Earn XP, level up from Logic Novice to Silicon Architect, keep streaks and unlock badges.</p></div>
      </div>
    </div>
  </section>

  <section class="block soft">
    <div class="container">
      <div class="sec-head">
        <span class="eyebrow">Learning path</span>
        <h2>Seven tracks, beginner to tape-out ready</h2>
        <p>Follow the path in order, or jump straight to the topics you need for your next interview.</p>
      </div>
      <div class="track-grid">
        ${TRACKS.map((t) => {
          const pr = trackProgress(t.id);
          return `<a class="track-card" href="problems.html?track=${t.id}">
            <div class="top"><div class="ticon">${icon(t.icon, 26)}</div><div><h3>${t.title}</h3><div class="lvl">${t.level} · ${problemsOf(t.id).length} problems</div></div></div>
            <p>${t.blurb}</p>
            <div class="bar"><i style="width:${pr.pct}%"></i></div>
            <div class="foot"><span>${pr.done}/${pr.total} solved</span><span style="color:var(--g700);font-weight:600">${pr.done ? 'Continue' : 'Start'} →</span></div>
          </a>`;
        }).join('')}
      </div>
    </div>
  </section>

  <section class="block">
    <div class="container feature-split">
      <div>
        <span class="eyebrow">Built-in simulator</span>
        <h2 style="font-size:clamp(28px,3.4vw,40px);font-weight:800;margin:14px 0 12px">A real event-driven Verilog simulator — right in your tab</h2>
        <p class="muted" style="font-size:16.5px">RTLForge ships its own 4-state (0/1/x/z) simulation engine with proper blocking & non-blocking semantics, delta cycles, hierarchy, generate loops, functions, tasks and testbench system tasks. Nothing to install, nothing uploaded.</p>
        <ul class="feature-list">
          <li><span class="ck">${icon('check', 15, 2.6)}</span><div><b>Instant auto-grading</b><span>Your module vs. a golden reference, cycle by cycle — including async reset and X-propagation checks.</span></div></li>
          <li><span class="ck">${icon('check', 15, 2.6)}</span><div><b>Waveforms that explain the bug</b><span>Expected vs. yours, mismatches marked in red, zoom & hover to inspect every value.</span></div></li>
          <li><span class="ck">${icon('check', 15, 2.6)}</span><div><b>Helpful compiler messages</b><span>"q is a wire — declare it as reg", width mismatches, missing ports, latch-prone code and more.</span></div></li>
          <li><span class="ck">${icon('check', 15, 2.6)}</span><div><b>Free-form playground</b><span>Write your own testbenches with $display, $monitor, # delays and share them with a link.</span></div></li>
        </ul>
      </div>
      <div class="mock">
        <div class="mock-bar"><i></i><i></i><i></i><span style="margin-left:8px">seq_1011.v — Sequence Detector</span></div>
        <div class="mock-body">
          <div class="mock-code">${highlight(MOCK_CODE)}</div>
          <div class="mock-res">
            <div class="verdict pass" style="margin:0;padding:12px 14px"><div class="big" style="width:38px;height:38px">${icon('check', 20, 3)}</div><div><h3 style="font-size:15px">Accepted</h3><p>400 / 400 cycles match</p></div></div>
            <div class="stat-row" style="margin:0"><div class="stat"><b>400</b><span>cycles</span></div><div class="stat"><b>0</b><span>mismatches</span></div><div class="stat"><b>+25</b><span>XP</span></div></div>
            <div style="border:1px solid var(--line);border-radius:12px;padding:10px">${miniWave()}</div>
          </div>
        </div>
      </div>
    </div>
  </section>

  <section class="block soft">
    <div class="container">
      <div class="sec-head">
        <span class="eyebrow">Interview-grade</span>
        <h2>The designs real VLSI interviews ask for</h2>
        <p>Not toy puzzles — the blocks you'll find inside every SoC, with specs written the way design documents are.</p>
      </div>
      <div class="showcase">
        ${featured.map((p) => `<a class="show-item" href="problem.html?id=${p.id}"><span class="n">#${String(p.n).padStart(2, '0')}</span><div><b>${p.title}</b><span>${p.summary}</span></div></a>`).join('')}
      </div>
      <div style="text-align:center;margin-top:28px"><a class="btn btn-ghost" href="problems.html">Browse all ${PROBLEMS.length} problems ${icon('arrow', 16)}</a></div>
    </div>
  </section>

  <section class="block">
    <div class="container">
      <div class="cta-band">
        <div><h2>Your first circuit is 60 seconds away.</h2><p>No sign-up. Progress is saved in your browser — export it any time.</p></div>
        <a class="btn btn-white" href="problem.html?id=${next.id}" style="--bh:52px;padding:0 26px">Start forging ${icon('arrow', 18)}</a>
      </div>
    </div>
  </section>
  ${footer()}`;
}

export function footer() {
  return `<footer class="footer"><div class="container fgrid">
    <div class="fbrand"><a class="brand" href="./"><img src="./favicon.svg" width="26" height="26" alt=""/><span>RTL<b>Forge</b></span></a><p>Practice Verilog on real silicon problems — free, in your browser.</p></div>
    <div><h4>Practice</h4><a href="problems.html">All problems</a><a href="problems.html?track=basics">Start with Foundations</a><a href="problems.html?track=soc">Interview designs</a><a href="playground.html">Playground</a></div>
    <div><h4>Learn</h4><a href="guide.html">How to use RTLForge</a><a href="learn.html">Verilog field guide</a><a href="guide.html#faq">Common questions</a></div>
    <div><h4>You</h4><a href="dashboard.html">Dashboard</a><a href="dashboard.html#learners">Learners on this device</a></div>
  </div></footer>`;
}
