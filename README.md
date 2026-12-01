<p align="center">
  <img src="public/favicon.svg" width="72" alt="RTLForge logo" />
</p>

<h1 align="center">RTLForge</h1>
<p align="center"><b>Practice Verilog on real silicon problems — right in your browser.</b></p>

RTLForge is a free, modern Verilog / VLSI practice platform. Students write RTL, simulate it instantly in the browser, debug with waveforms, and track their progress from logic gates all the way to UARTs, FIFOs and arbiters.

## Features

- **59 real design problems** in 7 tracks: Foundations, Vectors & Operators, Combinational Blocks, Arithmetic, Sequential Logic, FSMs and Real-World SoC Blocks (UART TX, synchronous FIFO, round-robin arbiter, register file, MAC, PWM, moving-average filter, RISC-V immediate decoder…).
- **Built-in Verilog simulator**: a 4-state (0/1/x/z), event-driven engine written from scratch in JavaScript. It handles blocking and non-blocking assignments, delta cycles, hierarchy, parameters, `generate`, functions, tasks, memories, gate primitives and testbench system tasks (`$display`, `$monitor`, `$finish`, `#delay`, `@(event)`, `wait` …). It runs in a Web Worker, so nothing is installed and nothing is uploaded.
- **Auto-grading against a golden reference**: exhaustive or randomised stimulus, cycle-accurate comparison (including async-reset timing and X checks), and per-output mismatch reports.
- **Learning built in**: concept notes for every problem, auto-generated interface diagrams, gate/MUX/FF/FSM schematics, truth tables, expected waveforms, progressive hints and a locked reference solution.
- **Waveform viewer**: expected vs. your output, mismatches marked in red, zoom/pan, cursor readout, and HEX/DEC/BIN display.
- **Progress tracking**: XP, levels (Logic Novice → Silicon Architect), streaks, an activity heatmap, badges, per-track progress, plus export/import of your progress.
- **Playground**: free-form Verilog with your own testbenches, ready-made examples, and shareable links.
- Premium white & green design that works on desktop and mobile.

## Getting started

```bash
npm install
npm run dev       # local dev server
npm test          # verifies every reference solution and the grader
npm run build     # production build in dist/
```

## Deploying

The workflow in `.github/workflows/deploy.yml` builds the site and publishes it to **GitHub Pages** on every push to `main`. Turn it on once under **Settings → Pages → Source: GitHub Actions**.

## Pages

| Page | URL |
|---|---|
| Home | `index.html` |
| All problems (filter by track) | `problems.html`, `problems.html?track=fsm` |
| Problem workspace | `problem.html?id=uart-tx` |
| Playground | `playground.html` |
| Verilog field guide | `learn.html` |
| How to use RTLForge | `guide.html` |
| Dashboard | `dashboard.html` |

## Project layout

```
src/engine/      Verilog lexer, parser, elaborator, simulator and grader
src/data/        Problem bank (specs, concepts, hints, reference solutions, test plans)
*.html           One HTML file per page (Vite multi-page build)
src/entries/     Entry script for each page
src/layout.js    Shared navigation, profile menu and onboarding
src/pages/       Home, Problems, Problem workspace, Playground, Dashboard, Learn, Guide
src/ui/          Editor (CodeMirror 6), waveform viewer, SVG diagrams, markdown
tests/           Node test suites for the engine and every problem
```

## Adding a problem

Add an object to `src/data/problems-comb.js` or `src/data/problems-seq.js` with `ports`, `task`, `concept`, `hints`, a reference `solution` and an optional `test` plan. Then run `npm test`, which checks that the reference passes and that the empty starter fails.

## License

MIT
