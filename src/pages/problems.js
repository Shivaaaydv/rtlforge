import { PROBLEMS, TRACKS, problemsOf } from '../data/index.js';
import { trackProgress, status, getState } from '../store.js';
import { icon } from '../ui/icons.js';
import { esc } from '../ui/md.js';
import { footer } from './home.js';

export function renderProblems(app, trackId) {
  const st = { q: '', diff: 'All', show: 'All' };
  const solved = Object.keys(getState().solved).length;
  app.innerHTML = `
  <div class="page-head"><div class="container">
    <span class="eyebrow">${icon('layers', 14)} Problem set</span>
    <h1>${PROBLEMS.length} problems. ${solved} solved.</h1>
    <p>Work through the tracks in order, or filter by difficulty. Every problem auto-grades against a golden reference model.</p>
  </div></div>
  <div class="container plist-wrap">
    <aside class="side">
      <div class="lbl">Tracks</div>
      <a href="problems.html" class="${!trackId ? 'active' : ''}">All tracks <small>${PROBLEMS.length}</small></a>
      ${TRACKS.map((t) => { const pr = trackProgress(t.id); return `<a href="problems.html?track=${t.id}" class="${trackId === t.id ? 'active' : ''}">${t.title} <small>${pr.done}/${pr.total}</small></a>`; }).join('')}
    </aside>
    <div>
      <div class="toolbar">
        <label class="search">${icon('search', 18)}<input id="q" placeholder="Search problems, e.g. FIFO, mux, counter…" autocomplete="off"/></label>
        <div class="seg" id="diff">${['All', 'Easy', 'Medium', 'Hard'].map((d) => `<button data-v="${d}" class="${d === 'All' ? 'on' : ''}">${d}</button>`).join('')}</div>
        <div class="seg" id="show">${['All', 'Todo', 'Solved'].map((d) => `<button data-v="${d}" class="${d === 'All' ? 'on' : ''}">${d}</button>`).join('')}</div>
      </div>
      <div id="list"></div>
    </div>
  </div>
  ${footer()}`;

  const list = app.querySelector('#list');
  const draw = () => {
    const q = st.q.toLowerCase();
    const tracks = trackId ? TRACKS.filter((t) => t.id === trackId) : TRACKS;
    let html = '';
    for (const t of tracks) {
      const ps = problemsOf(t.id).filter((p) => {
        if (st.diff !== 'All' && p.difficulty !== st.diff) return false;
        const s = status(p.id);
        if (st.show === 'Solved' && s !== 'done') return false;
        if (st.show === 'Todo' && s === 'done') return false;
        if (q && !(`${p.title} ${p.summary} ${p.id}`.toLowerCase().includes(q))) return false;
        return true;
      });
      if (!ps.length) continue;
      const pr = trackProgress(t.id);
      html += `<div class="track-sec">
        <div class="track-sec-head"><div class="ticon">${icon(t.icon, 22)}</div><div><h2>${t.title}</h2><p>${t.blurb}</p></div>
          <div class="prog">${pr.done}/${pr.total} solved<div class="bar"><i style="width:${pr.pct}%"></i></div></div></div>
        ${ps.map((p) => {
          const s = status(p.id);
          return `<a class="prow" href="problem.html?id=${p.id}">
            <span class="st ${s}">${s === 'done' ? icon('check', 15, 3) : String(p.n).padStart(2, '0')}</span>
            <div><b>${esc(p.title)}</b><span class="s">${esc(p.summary)}</span></div>
            <span class="xp">+${p.xp} XP</span>
            <span class="diff ${p.difficulty}">${p.difficulty}</span>
          </a>`;
        }).join('')}
      </div>`;
    }
    list.innerHTML = html || `<div class="empty" style="padding:60px 0"><div class="ic">${icon('search', 22)}</div>No problems match these filters.</div>`;
  };
  app.querySelector('#q').addEventListener('input', (e) => { st.q = e.target.value; draw(); });
  for (const id of ['diff', 'show']) {
    app.querySelector('#' + id).addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (!b) return;
      st[id] = b.dataset.v;
      b.parentElement.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      draw();
    });
  }
  draw();
}
