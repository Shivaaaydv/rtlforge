import { boot } from '../layout.js';
import { renderHome } from '../pages/home.js';

// Links from the old single-page version (#/p/id, #/playground?code=…) still work
const h = location.hash;
const legacy = [[/^#\/p\/([\w-]+)/, (m) => `problem.html?id=${m[1]}`], [/^#\/problems\/([\w-]+)/, (m) => `problems.html?track=${m[1]}`], [/^#\/problems/, () => 'problems.html'], [/^#\/playground\?code=(.+)$/, (m) => `playground.html#code=${m[1]}`], [/^#\/playground/, () => 'playground.html'], [/^#\/reference/, () => 'learn.html'], [/^#\/dashboard/, () => 'dashboard.html']];
let moved = false;
for (const [re, to] of legacy) { const m = h.match(re); if (m) { location.replace(to(m)); moved = true; break; } }
if (!moved) boot('home', (app) => { renderHome(app); });
