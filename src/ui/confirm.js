import { icon } from './icons.js';

/** Styled confirmation dialog that works well on touch devices. Resolves true/false. */
export function confirmDialog({ title, body, ok = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const wrap = document.createElement('div');
    wrap.className = 'modal-back';
    wrap.innerHTML = `
      <div class="modal" role="alertdialog" aria-modal="true" aria-labelledby="cfT" style="max-width:420px">
        <div class="ob-logo" style="width:64px;height:64px;border-radius:20px;${danger ? 'background:var(--red-bg);border-color:#ffd3d3;color:var(--red)' : 'color:var(--g700)'}">${icon(danger ? 'reset' : 'alert', 28)}</div>
        <h2 id="cfT" style="font-size:23px">${title}</h2>
        <p class="muted">${body}</p>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn btn-ghost" data-v="0" style="flex:1">Cancel</button>
          <button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-v="1" style="flex:1">${ok}</button>
        </div>
      </div>`;
    const done = (v) => { wrap.remove(); document.body.style.overflow = ''; window.removeEventListener('keydown', key); resolve(v); };
    const key = (e) => { if (e.key === 'Escape') done(false); };
    wrap.addEventListener('click', (e) => {
      if (e.target === wrap) return done(false);
      const b = e.target.closest('[data-v]');
      if (b) done(b.dataset.v === '1');
    });
    window.addEventListener('keydown', key);
    document.body.append(wrap);
    document.body.style.overflow = 'hidden';
    wrap.querySelector('[data-v="1"]').focus();
  });
}
