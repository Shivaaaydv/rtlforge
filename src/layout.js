// Shared shell for every page: fonts, styles, navigation bar, profile menu, onboarding.
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/600.css';
import './styles.css';

import { onChange, level, xp, streak, hasProfile, currentProfile, listProfiles, switchProfile, resetProgress } from './store.js';
import { showOnboarding } from './ui/onboard.js';
import { confirmDialog } from './ui/confirm.js';
import { toast } from './ui/fx.js';
import { icon } from './ui/icons.js';
import { esc } from './ui/md.js';
import { warm } from './runner.js';

export const NAV = [
  { id: 'problems', href: 'problems.html', label: 'Problems', icon: 'layers' },
  { id: 'playground', href: 'playground.html', label: 'Playground', icon: 'terminal' },
  { id: 'learn', href: 'learn.html', label: 'Learn', icon: 'book' },
  { id: 'guide', href: 'guide.html', label: 'Guide', icon: 'bulb' },
  { id: 'dashboard', href: 'dashboard.html', label: 'Dashboard', icon: 'chart' },
];

/** Show a toast on the next page load (used before reloading / navigating). */
export function flash(html) {
  try { sessionStorage.setItem('rtlforge.flash', html); } catch { /* ignore */ }
}

const initials = (n) => (n || '?').trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

function navHtml(page) {
  return `
  <div class="nav-inner">
    <a class="brand" href="./" aria-label="RTLForge home">
      <img src="./favicon.svg" alt="" width="30" height="30" />
      <span>RTL<b>Forge</b></span>
    </a>
    <nav class="nav-links" id="navLinks" aria-label="Main">
      <a href="./" class="only-mobile ${page === 'home' ? 'active' : ''}">${icon('cpu', 18)} Home</a>
      ${NAV.map((n) => `<a href="${n.href}" class="${page === n.id ? 'active' : ''}" ${page === n.id ? 'aria-current="page"' : ''}><span class="only-mobile">${icon(n.icon, 18)}</span> ${n.label}</a>`).join('')}
    </nav>
    <div class="nav-right">
      <div class="pmenu" id="pmenu"><button class="xp-chip" id="xpChip" aria-haspopup="true" aria-expanded="false" title="Your profile"></button><div class="pdrop" id="pdrop" hidden></div></div>
      <a class="btn btn-primary btn-sm nav-cta" href="problems.html">Start practising</a>
      <button class="nav-burger" id="burger" aria-label="Open menu" aria-expanded="false"><span></span><span></span></button>
    </div>
  </div>`;
}

function updateChip() {
  const chip = document.getElementById('xpChip');
  if (!chip) return;
  if (!hasProfile()) { chip.innerHTML = `<span class="lvl">${icon('zap', 13)}</span><span class="xtxt">Get started</span>`; return; }
  const l = level();
  const s = streak();
  chip.innerHTML = `<span class="lvl" title="Level ${l.n}">${esc(initials(currentProfile()?.name))}</span><span class="xtxt">${xp()} XP${s ? ` <span class="fire">${icon('flame', 14)}</span>${s}` : ''}</span>`;
}

function renderMenu(drop) {
  const cp = currentProfile();
  const l = level();
  drop.innerHTML = `
    <div class="pd-head"><span class="lvl big">${esc(initials(cp?.name))}</span><div><b>${esc(cp?.name || '')}</b><span>Level ${l.n} · ${l.title}</span></div></div>
    <a href="dashboard.html">${icon('chart', 16)} My dashboard</a>
    ${listProfiles().filter((p) => p.id !== cp?.id).map((p) => `<button data-switch="${p.id}"><span class="lvl sm">${esc(initials(p.name))}</span> Switch to ${esc(p.name)}</button>`).join('')}
    <button data-new>${icon('sparkle', 16)} New learner (start from scratch)</button>
    <button data-reset class="danger">${icon('reset', 16)} Reset my progress</button>`;
}

function wireNav() {
  const pdrop = document.getElementById('pdrop');
  const chip = document.getElementById('xpChip');
  const toggleMenu = (show) => { pdrop.hidden = !show; chip.setAttribute('aria-expanded', String(show)); };
  chip.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!hasProfile()) { showOnboarding(); return; }
    renderMenu(pdrop);
    toggleMenu(pdrop.hidden);
  });
  pdrop.addEventListener('click', (e) => {
    const b = e.target.closest('button, a');
    if (!b) return;
    toggleMenu(false);
    if (b.dataset.switch) { switchProfile(b.dataset.switch); flash(`${icon('check', 16)} Switched to ${esc(currentProfile().name)}`); location.reload(); }
    if (b.dataset.new !== undefined) showOnboarding({ allowClose: true });
    if (b.dataset.reset !== undefined) {
      confirmDialog({ title: 'Reset all progress?', body: 'Your XP, solved problems, badges, streak and saved code will go back to zero so you can solve everything again.', ok: 'Yes, reset everything', danger: true }).then((ok) => {
        if (!ok) return;
        resetProgress();
        flash(`${icon('reset', 16)} Progress reset — every problem is unsolved again`);
        location.reload();
      });
    }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('#pmenu')) toggleMenu(false); });
  const burger = document.getElementById('burger');
  burger.addEventListener('click', () => {
    const open = document.getElementById('navLinks').classList.toggle('open');
    burger.setAttribute('aria-expanded', String(open));
  });
}

/**
 * Boot a page.
 * @param {string} page   nav id of this page ('home', 'problems', ...)
 * @param {(app: HTMLElement) => (string|void)} render  renders the page; may return a document title
 */
export function boot(page, render) {
  const header = document.getElementById('nav');
  header.innerHTML = navHtml(page);
  document.body.dataset.page = page;
  wireNav();
  onChange(updateChip);
  updateChip();
  const app = document.getElementById('app');
  const title = render(app);
  if (title) document.title = `${title} · RTLForge`;
  try {
    const f = sessionStorage.getItem('rtlforge.flash');
    if (f) { sessionStorage.removeItem('rtlforge.flash'); setTimeout(() => toast(f, 3000), 200); }
  } catch { /* ignore */ }
  if (!hasProfile()) setTimeout(() => showOnboarding(), 350);
  // spin up the simulator worker early on pages that simulate
  if (page === 'problems' || page === 'playground' || page === 'home') setTimeout(warm, 600);
}

export const params = new URLSearchParams(location.search);
