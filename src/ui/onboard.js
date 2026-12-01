import { createProfile, listProfiles, switchProfile } from '../store.js';
import { icon } from './icons.js';
import { esc } from './md.js';

let open = false;

/** Welcome dialog for a brand-new learner (or to add another learner on a shared device). */
export function showOnboarding({ allowClose = false } = {}) {
  if (open) return;
  open = true;
  const others = listProfiles();
  const wrap = document.createElement('div');
  wrap.className = 'modal-back';
  wrap.innerHTML = `
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="obTitle">
      ${allowClose ? `<button class="modal-x icon-btn" aria-label="Close">${icon('x', 18)}</button>` : ''}
      <div class="ob-logo"><img src="./favicon.svg" width="56" height="56" alt=""/></div>
      <h2 id="obTitle">${allowClose ? 'Add a new learner' : 'Welcome to RTL<span class="grad-text">Forge</span>'}</h2>
      <p class="muted">${allowClose ? 'A fresh profile starts from zero: no XP, no solved problems, no saved code.' : 'Your journey starts from zero: 0 XP, Level 1, every problem unsolved. Tell us your name to create your learner profile.'}</p>
      <form id="obForm">
        <label class="field"><span>Your name</span><input id="obName" maxlength="40" placeholder="e.g. Priya Sharma" autocomplete="name" required/></label>
        <button class="btn btn-primary btn-lg" type="submit" style="width:100%">${icon('zap', 18)} Start from scratch</button>
      </form>
      <ul class="ob-points">
        <li>${icon('check', 16, 2.6)} ${'Progress is saved privately on this device'}</li>
        <li>${icon('check', 16, 2.6)} Sharing a lab computer? Each learner gets a separate profile</li>
      </ul>
      ${!allowClose && others.length ? `<div class="ob-others"><span class="muted">Already learning here?</span>${others.map((p) => `<button class="chip" data-id="${p.id}">${esc(p.name)}</button>`).join('')}</div>` : ''}
    </div>`;
  document.body.append(wrap);
  document.body.style.overflow = 'hidden';
  const input = wrap.querySelector('#obName');
  setTimeout(() => input.focus(), 50);
  const close = () => { wrap.remove(); document.body.style.overflow = ''; open = false; };
  wrap.querySelector('#obForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const n = input.value.trim();
    if (!n) { input.focus(); return; }
    createProfile(n);
    close();
    try { sessionStorage.setItem('rtlforge.flash', `Welcome, ${esc(n)}! Your journey starts at 0 XP.`); } catch { /* ignore */ }
    location.reload();
  });
  wrap.querySelectorAll('[data-id]').forEach((b) => b.addEventListener('click', () => {
    switchProfile(b.dataset.id);
    close();
    location.reload();
  }));
  if (allowClose) {
    wrap.querySelector('.modal-x').addEventListener('click', close);
    wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });
    wrap.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  }
}
