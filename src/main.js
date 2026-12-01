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
import { onChange, level, xp, streak, hasProfile, currentProfile, listProfiles, switchProfile, resetProgress } from './store.js';
import { confirmDialog } from './ui/confirm.js';
import { toast } from './ui/fx.js';
import { showOnboarding } from './ui/onboard.js';
import { esc } from './ui/md.js';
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

const initials = (n) => (n || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

function updateChip() {
  const chip = document.getElementById('xpChip');
  if (!hasProfile()) { chip.innerHTML = `<span class="lvl">${icon('zap', 13)}</span><span class="xtxt">Get started</span>`; return; }
  const l = level();
  const s = streak();
  chip.innerHTML = `<span class="lvl" title="Level ${l.n}">${esc(initials(currentProfile()?.name))}</span><span class="xtxt">${xp()} XP${s ? ` <span class="fire">${icon('flame', 14)}</span>${s}` : ''}</span>`;
}

function renderMenu() {
  const drop = document.getElementById('pdrop');
  const cp = currentProfile();
  const l = level();
  drop.innerHTML = `
    <div class="pd-head"><span class="lvl big">${esc(initials(cp?.name))}</span><div><b>${esc(cp?.name || '')}</b><span>Level ${l.n} · ${l.title}</span></div></div>
    <a href="#/dashboard">${icon('chart', 16)} My dashboard</a>
    ${listProfiles().filter((p) => p.id !== cp?.id).map((p) => `<button data-switch="${p.id}"><span class="lvl sm">${esc(initials(p.name))}</span> Switch to ${esc(p.name)}</button>`).join('')}
    <button data-new>${icon('sparkle', 16)} New learner (start from scratch)</button>
    <button data-reset class="danger">${icon('reset', 16)} Reset my progress</button>`;
}
const pdrop = document.getElementById('pdrop');
const toggleMenu = (show) => {
  pdrop.hidden = !show;
  document.getElementById('xpChip').setAttribute('aria-expanded', String(show));
};
document.getElementById('xpChip').addEventListener('click', (e) => {
  e.stopPropagation();
  if (!hasProfile()) { showOnboarding(); return; }
  renderMenu();
  toggleMenu(pdrop.hidden);
});
pdrop.addEventListener('click', (e) => {
  const b = e.target.closest('button, a');
  if (!b) return;
  toggleMenu(false);
  if (b.dataset.switch) { switchProfile(b.dataset.switch); route(); }
  if (b.dataset.new !== undefined) showOnboarding({ allowClose: true });
  if (b.dataset.reset !== undefined) {
    confirmDialog({ title: 'Reset all progress?', body: 'Your XP, solved problems, badges, streak and saved code will go back to zero so you can solve everything again.', ok: 'Yes, reset everything', danger: true }).then((ok) => {
      if (!ok) return;
      resetProgress();
      route();
      toast(`${icon('reset', 16)} Progress reset — every problem is unsolved again`);
    });
  }
});
document.addEventListener('click', (e) => { if (!e.target.closest('#pmenu')) toggleMenu(false); });

document.getElementById('burger').addEventListener('click', () => document.getElementById('navLinks').classList.toggle('open'));
window.addEventListener('hashchange', route);
onChange(updateChip);
updateChip();
route();
if (!hasProfile()) setTimeout(() => showOnboarding(), 350);
// spin up the simulator worker early so the first Run is instant
setTimeout(warm, 400);

