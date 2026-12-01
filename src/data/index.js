import comb from './problems-comb.js';
import seq from './problems-seq.js';

export const TRACKS = [
  { id: 'basics', title: 'Foundations', icon: 'cell', blurb: 'Modules, ports, assign and the standard-cell gates every chip is built from.', level: 'Beginner' },
  { id: 'vectors', title: 'Vectors & Operators', icon: 'bus', blurb: 'Buses, part-selects, concatenation, reductions — the vocabulary of datapaths.', level: 'Beginner' },
  { id: 'comb', title: 'Combinational Blocks', icon: 'mux', blurb: 'Muxes, decoders, encoders and code converters used in every SoC.', level: 'Intermediate' },
  { id: 'arith', title: 'Arithmetic Circuits', icon: 'adder', blurb: 'Adders, ALUs, multipliers and DSP-style saturating math.', level: 'Intermediate' },
  { id: 'seq', title: 'Sequential Logic', icon: 'ff', blurb: 'Flip-flops, resets, counters, shift registers, LFSRs and synchronizers.', level: 'Intermediate' },
  { id: 'fsm', title: 'Finite State Machines', icon: 'fsm', blurb: 'Mealy & Moore machines, sequence detectors and controllers.', level: 'Advanced' },
  { id: 'soc', title: 'Real-World SoC Blocks', icon: 'chip', blurb: 'UART, FIFO, arbiter, register file, PWM, MAC — interview-grade designs.', level: 'Advanced' },
];

const XP = { Easy: 10, Medium: 25, Hard: 50 };

function starterFor(p) {
  if (p.starter) return p.starter;
  const isSeq = p.test?.type === 'seq';
  const lines = p.ports.map((q) => `  ${q.dir.padEnd(6)} ${q.w > 1 ? `[${q.w - 1}:0] ` : ''}${q.name}`);
  return `module top_module (\n${lines.join(',\n')}\n);\n\n  // ${isSeq ? 'Describe your sequential logic here' : 'Write your logic here'}\n\nendmodule\n`;
}

export const PROBLEMS = [...comb, ...seq].map((p, i) => ({
  ...p,
  n: i + 1,
  xp: XP[p.difficulty],
  starter: starterFor(p),
  test: p.test || { type: 'comb' },
}));

export const byId = new Map(PROBLEMS.map((p) => [p.id, p]));
export const trackById = new Map(TRACKS.map((t) => [t.id, t]));
export const problemsOf = (trackId) => PROBLEMS.filter((p) => p.track === trackId);
