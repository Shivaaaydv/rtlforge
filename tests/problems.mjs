import { PROBLEMS } from '../src/data/index.js';
import { checkProblem, truthTable } from '../src/engine/index.js';
let bad = 0;
for (const p of PROBLEMS) {
  const r = checkProblem(p, p.solution);
  const s = checkProblem(p, p.starter);
  // mutant: invert first output assignment by replacing solution's 'top_module' with wrapper that inverts?  simple: tie outputs to 0
  const ok = r.status === 'pass';
  const starterFails = s.status !== 'pass';
  let tt = null; try { tt = truthTable(p); } catch (e) { tt = 'ERR ' + e.message; }
  if (!ok || !starterFails || typeof tt === 'string') bad++;
  console.log(`${ok ? 'OK ' : 'BAD'} ${p.id.padEnd(14)} ${r.status} ${r.total} mm=${r.mismatches} ${r.ms.toFixed(0)}ms starter=${s.status}${s.errors?.[0] ? ' ('+s.errors[0].msg.slice(0,60)+')' : ''} ${r.errors?.[0]?.msg ?? ''} ${typeof tt === 'string' ? tt : ''} warn=${r.warnings.length}`);
}
console.log('problems', PROBLEMS.length, 'bad', bad);
