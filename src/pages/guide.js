import { icon } from '../ui/icons.js';
import { md, highlight } from '../ui/md.js';
import { footer } from './home.js';

const STEPS = [
  {
    t: 'Create your learner profile', i: 'sparkle',
    b: 'On your first visit RTLForge asks for your name. Your profile starts at **0 XP, Level 1**, with every problem unsolved. Sharing a computer? Each person can add their own profile from the round name button at the top-right → **New learner**.',
    link: null,
  },
  {
    t: 'Pick a problem', i: 'layers',
    b: 'Open **Problems**. Problems are grouped into 7 tracks, from *Foundations* to *Real-World SoC Blocks*. Beginners should start with problem #1 and go in order. Use the search box or the **Easy / Medium / Hard** filter to find a topic.',
    link: ['problems.html', 'Open Problems'],
  },
  {
    t: 'Read the task and the concept', i: 'book',
    b: 'The left side of a problem page has four tabs:\n\n- **Problem** — what to build, the module interface (ports) and the expected behaviour (truth table or waveform)\n- **Concept** — the theory you need, with examples\n- **Hints** — open one at a time if you are stuck\n- **Solution** — unlocks after you solve it (revealing it early gives only half XP)',
    link: null,
  },
  {
    t: 'Write your Verilog', i: 'code',
    b: 'Type your design in the editor on the right. The module name and ports are already written for you — keep them exactly as given. Your code is saved automatically.',
    code: `module top_module (input a, input b, output out);
  assign out = a & b;   // your logic here
endmodule`,
  },
  {
    t: 'Run, then Submit', i: 'play',
    b: '- **Run** (Ctrl + Enter) quickly checks a few sample tests — use it while you work.\n- **Submit** (Ctrl + S) runs the full test suite. If everything matches, the problem is marked **Solved** and you earn XP.',
    link: null,
  },
  {
    t: 'Read the result & waveform', i: 'wave',
    b: 'If something is wrong you will see **Mismatch found** and a waveform. Blue rows are inputs, green rows are the expected outputs, and a **red** row/marker shows exactly where your output differs. Hover over the waveform to read values; drag to move, Ctrl + scroll to zoom. Compile errors show the line number — click the error to jump there.',
    link: null,
  },
  {
    t: 'Track your progress', i: 'chart',
    b: 'Open **Dashboard** to see your XP, level, streak, badges, progress in each track and recent submissions. You can export a backup file and import it on another device.',
    link: ['dashboard.html', 'Open Dashboard'],
  },
  {
    t: 'Experiment in the Playground', i: 'terminal',
    b: 'The **Playground** runs any Verilog you write — your own modules plus a testbench with `$display`, `#` delays and `$finish`. Pick an example from the menu, press **Run**, then open the **Waveform** tab. **Share** copies a link with your code.',
    link: ['playground.html', 'Open Playground'],
  },
];

const FAQ = [
  ['Do I need to install anything or sign up?', 'No. RTLForge runs completely in your browser — the Verilog simulator is built into the website. You only type your name once to create a profile.'],
  ['Where is my progress saved?', 'In this browser on this device. Other people on other devices start from zero with their own progress. To move your progress, use **Dashboard → Export** and then **Import** on the other device.'],
  ['How do I start everything again?', 'Dashboard → **Start over → Reset all progress**, or the round name button at the top-right → **Reset my progress**. To redo only one problem, open it and press **Solve again** next to the *Solved* badge.'],
  ['My output shows "x" — what does that mean?', '**x** means *unknown*. Usually a register was never reset or a signal is never assigned. Check that every output gets a value, and that your reset sets all registers.'],
  ['"is a wire — declare it as reg"?', 'Signals assigned inside an `always` block must be declared `reg` (for example `output reg [3:0] q`). Signals driven by `assign` stay `wire`.'],
  ['What is the difference between Run and Submit?', '**Run** checks a small sample and never changes your progress. **Submit** runs the full test suite (hundreds of cycles) and records the attempt; passing it marks the problem solved.'],
  ['Does it work on a phone?', 'Yes — every page works on phones, tablets and computers. For writing longer designs a laptop with a keyboard is more comfortable.'],
];

export function renderGuide(app) {
  app.innerHTML = `
  <div class="page-head"><div class="container">
    <span class="eyebrow">${icon('bulb', 14)} Guide</span>
    <h1>How to use RTLForge</h1>
    <p>New here? This page explains everything in 8 simple steps. It takes about two minutes to read.</p>
  </div></div>
  <div class="container guide">
    <nav class="guide-toc" aria-label="On this page">
      <div class="lbl">On this page</div>
      ${STEPS.map((s, i) => `<a href="#step-${i + 1}"><span>${i + 1}</span>${s.t}</a>`).join('')}
      <a href="#faq"><span>?</span>Common questions</a>
    </nav>
    <div>
      <ol class="gsteps">
        ${STEPS.map((s, i) => `
        <li class="gstep" id="step-${i + 1}">
          <div class="gnum">${i + 1}</div>
          <div class="gbody">
            <h2>${icon(s.i, 20)} ${s.t}</h2>
            <div class="prose">${md(s.b)}</div>
            ${s.code ? `<div class="prose"><pre><code>${highlight(s.code)}</code></pre></div>` : ''}
            ${s.link ? `<a class="btn btn-ghost btn-sm" href="${s.link[0]}">${s.link[1]} ${icon('arrow', 14)}</a>` : ''}
          </div>
        </li>`).join('')}
      </ol>
      <div class="dcard" id="faq">
        <h3 style="font-size:22px">Common questions</h3>
        ${FAQ.map(([q, a]) => `<details class="hint"><summary>${q} <span class="muted">${icon('right', 16)}</span></summary><div class="prose">${md(a)}</div></details>`).join('')}
      </div>
      <div class="cta-band" style="margin-top:24px">
        <div><h2>Ready? Your first problem takes a minute.</h2><p>Start with “Tie-High Cell” — one line of Verilog.</p></div>
        <a class="btn btn-white" href="problem.html?id=tie-high" style="--bh:52px;padding:0 26px">Solve problem #1 ${icon('arrow', 18)}</a>
      </div>
    </div>
  </div>
  ${footer()}`;
}
