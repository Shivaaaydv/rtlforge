import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/600.css';
import './styles.css';

import { renderHome } from './pages/home.js';
import { renderProblems } from './pages/problems.js';
import { renderProblem } from './pages/problem.js';
import { renderPlayground } from './pages/playground.js';
import { renderDashboard } from './pages/dashboard.js';
import { renderReference } from './pages/reference.js';
import { onChange, level, xp, streak } from './store.js';
import { icon } from './ui/icons.js';
import { warm } from './runner.js';

const app = document.getElementById('app');
let cleanup = null;

const routes = [
  [/^\/?$/, () => renderHome(app), 'home'],
  [/^\/problems(?:\/([\w-]+))?$/, (m) => renderProblems(app, m[1]), 'problems'],
  [/^\/p\/([\w-]+)$/, (m) => renderProblem(app, m[1]), 'problems'],
  [/^\/playground$/, () => renderPlayground(app), 'playground'],
  [/^\/dashboard$/, () => renderDashboard(app), 'dashboard'],
  [/^\/reference$/, () => renderReference(app), 'reference'],
];

function route() {
  const hash = location.hash.replace(/^#/, '') || '/';
  const [path] = hash.split('?');
  if (typeof cleanup === 'function') cleanup();
  cleanup = null;
  document.getElementById('navLinks').classList.remove('open');
  for (const [re, fn, nav] of routes) {
    const m = path.match(re);
    if (m) {
      document.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('active', a.dataset.nav === nav));
      document.body.dataset.page = nav;
      cleanup = fn(m) || null;
      if (!path.startsWith('/p/')) window.scrollTo(0, 0);
      return;
    }
  }
  app.innerHTML = `<div class="container" style="padding:100px 0;text-align:center"><h1>404 — net not found</h1><p class="muted">This signal isn't connected to anything.</p><a class="btn btn-primary" href="#/">Back home</a></div>`;
}

function updateChip() {
  const l = level();
  const s = streak();
  document.getElementById('xpChip').innerHTML = `<span class="lvl">${l.n}</span>${xp()} XP${s ? ` <span class="fire">${icon('flame', 14)}</span>${s}` : ''}`;
}

document.getElementById('burger').addEventListener('click', () => document.getElementById('navLinks').classList.toggle('open'));
window.addEventListener('hashchange', route);
onChange(updateChip);
updateChip();
route();
// spin up the simulator worker early so the first Run is instant
setTimeout(warm, 400);

