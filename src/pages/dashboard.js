import { PROBLEMS, TRACKS, byId } from '../data/index.js';
import { getState, xp, level, streak, trackProgress, badges, setName, exportProgress, importProgress, resetProgress, nextUnsolved, hasProfile, listProfiles, currentProfile, switchProfile, deleteProfile } from '../store.js';
import { showOnboarding } from '../ui/onboard.js';
import { confirmDialog } from '../ui/confirm.js';
import { icon } from '../ui/icons.js';
import { esc } from '../ui/md.js';
import { toast } from '../ui/fx.js';
import { footer } from './home.js';

function ring(pct, size = 76) {
  const r = (size - 10) / 2, c = 2 * Math.PI * r;
  return `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#ecfdf3" stroke-width="8"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="url(#rg)" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(c * pct) / 100} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#32d583"/><stop offset="1" stop-color="#027a48"/></linearGradient></defs>
    <text x="50%" y="54%" text-anchor="middle" font-family="Inter" font-weight="800" font-size="16" fill="#0a1f16">${pct}%</text></svg>`;
}

function ago(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function renderDashboard(app) {
  const draw = () => {
    const st = getState();
    const lv = level();
    const solved = Object.keys(st.solved);
    const by = { Easy: 0, Medium: 0, Hard: 0 };
    const tot = { Easy: 0, Medium: 0, Hard: 0 };
    for (const p of PROBLEMS) { tot[p.difficulty]++; if (st.solved[p.id]) by[p.difficulty]++; }
    const attempts = Object.values(st.attempts).reduce((a, b) => a + b, 0);
    const name = st.name || currentProfile()?.name || 'New Learner';
    const initials = name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();

    // heatmap: last 22 weeks, columns = weeks
    const days = [];
    const end = new Date();
    const start = new Date(end);
    start.setDate(start.getDate() - (21 * 7 + end.getDay()));
    for (const d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      const n = st.activity[k] || 0;
      days.push(`<i class="${n ? 'l' + Math.min(4, Math.ceil(n / 2)) : ''}" title="${k}: ${n} submission${n === 1 ? '' : 's'}"></i>`);
    }
    const nx = nextUnsolved();
    app.innerHTML = `
    <div class="page-head"><div class="container">
      <span class="eyebrow">${icon('chart', 14)} Your progress</span>
      <h1>Dashboard</h1>
      <p>Everything is stored privately in this browser. Export a backup to move it to another device.</p>
    </div></div>
    <div class="container dash">
      <div>
        <div class="profile">
          <div class="avatar">${esc(initials)}</div>
          <div class="name">${esc(name)} <button id="rename">${icon('edit', 12)} edit</button></div>
          <div class="title">Level ${lv.n} · ${lv.title}</div>
          <div class="lvlbar"><div class="row"><span>${xp()} XP</span><span>${lv.next - xp()} XP to level ${lv.n + 1}</span></div><div class="track"><i style="width:${lv.pct}%"></i></div></div>
          <div class="pstats">
            <div><b>${solved.length}</b><span>solved</span></div>
            <div><b>${streak()}</b><span>day streak</span></div>
            <div><b>${attempts}</b><span>submissions</span></div>
          </div>
          <a class="btn btn-white btn-sm" style="margin-top:20px;width:100%" href="problem.html?id=${nx.id}">Next up: ${esc(nx.title)} ${icon('arrow', 14)}</a>
        </div>
        <div class="dcard" style="margin-top:20px">
          <h3>By difficulty</h3>
          ${['Easy', 'Medium', 'Hard'].map((d) => `<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;font-size:13.5px;margin-bottom:6px"><span class="diff ${d}">${d}</span><span class="mono muted">${by[d]} / ${tot[d]}</span></div><div class="bar"><i style="width:${(by[d] / tot[d]) * 100}%"></i></div></div>`).join('')}
        </div>
        <div class="dcard" id="learners">
          <h3>Learners on this device</h3>
          <div class="learners">${listProfiles().map((lp) => `<div class="learner ${lp.id === currentProfile()?.id ? 'cur' : ''}"><span class="lvl sm">${esc(lp.name.split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase())}</span><div><b>${esc(lp.name)}</b><span class="m">${lp.id === currentProfile()?.id ? 'Active now' : 'Joined ' + new Date(lp.created).toLocaleDateString()}</span></div><div class="act">${lp.id === currentProfile()?.id ? '' : `<button class="btn btn-ghost btn-xs" data-sw="${lp.id}">Switch</button>`}<button class="icon-btn" data-del="${lp.id}" title="Delete this learner">${icon('x', 15)}</button></div></div>`).join('') || '<p class="muted" style="margin:0">No learner profile yet.</p>'}</div>
          <button class="btn btn-ghost btn-sm" id="newL" style="margin-top:12px;width:100%">${icon('sparkle', 15)} New learner — start from scratch</button>
        </div>
        <div class="dcard">
          <h3>Backup</h3>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-ghost btn-sm" id="exp">${icon('download', 14)} Export</button>
            <label class="btn btn-ghost btn-sm">${icon('upload', 14)} Import<input type="file" id="imp" accept="application/json" hidden/></label>
          </div>
        </div>
        <div class="dcard reset-card">
          <h3>Start over</h3>
          <p>Clear all your XP, solved problems, badges, streak and saved code so you can solve everything again from scratch.</p>
          <button class="btn btn-danger" id="rst" style="width:100%">${icon('reset', 17)} Reset all progress</button>
        </div>
      </div>
      <div>
        <div class="dcard"><h3>Track progress <a href="problems.html" style="font-size:13px;font-weight:600">All problems →</a></h3>
          <div class="rings">${TRACKS.map((t) => { const pr = trackProgress(t.id); return `<a class="ring" href="problems.html?track=${t.id}">${ring(pr.pct)}<b>${t.title}</b><span>${pr.done}/${pr.total} solved</span></a>`; }).join('')}</div>
        </div>
        <div class="dcard"><h3>Activity <span class="muted" style="font-size:12.5px;font-weight:500">last 22 weeks</span></h3>
          <div class="heat">${days.join('')}</div>
          <div style="display:flex;gap:6px;align-items:center;justify-content:flex-end;font-size:12px;color:var(--muted);margin-top:8px">Less <span class="heat" style="grid-template-rows:13px;display:inline-grid"><i></i><i class="l1"></i><i class="l2"></i><i class="l3"></i><i class="l4"></i></span> More</div>
        </div>
        <div class="dcard"><h3>Badges <span class="muted" style="font-size:12.5px;font-weight:500">${badges().filter((b) => b.on).length} / ${badges().length} unlocked</span></h3>
          <div class="badges">${badges().map((b) => `<div class="bdg ${b.on ? 'on' : ''}"><div class="em">${icon(b.icon, 22)}</div><b>${b.title}</b><span>${b.desc}</span></div>`).join('')}</div>
        </div>
        <div class="dcard"><h3>Recent submissions</h3>
          <div class="recent">${st.history.length ? st.history.slice(0, 12).map((h) => { const p = byId.get(h.id); if (!p) return ''; const col = h.status === 'pass' ? 'var(--g500)' : h.status === 'fail' ? 'var(--red)' : 'var(--amber)'; return `<a href="problem.html?id=${p.id}"><span class="dotk" style="background:${col}"></span><span>${esc(p.title)}</span><span class="muted" style="font-size:12.5px">${h.status === 'pass' ? 'Accepted' : h.status === 'fail' ? 'Wrong output' : 'Error'}</span><time>${ago(h.at)}</time></a>`; }).join('') : `<div class="empty" style="min-height:100px">No submissions yet — <a href="problem.html?id=${nx.id}">solve your first problem</a>.</div>`}</div>
        </div>
      </div>
    </div>
    ${footer()}`;

    app.querySelector('#newL').addEventListener('click', () => showOnboarding({ allowClose: true }));
    app.querySelectorAll('[data-sw]').forEach((b) => b.addEventListener('click', () => { switchProfile(b.dataset.sw); draw(); toast(`${icon('check', 16)} Switched to ${esc(currentProfile().name)}`); }));
    app.querySelectorAll('[data-del]').forEach((b) => b.addEventListener('click', () => {
      const lp = listProfiles().find((x) => x.id === b.dataset.del);
      if (!lp || !confirm(`Delete ${lp.name}'s profile and all their progress on this device? This cannot be undone.`)) return;
      deleteProfile(lp.id);
      if (!hasProfile()) { showOnboarding(); }
      draw();
    }));
    app.querySelector('#rename').addEventListener('click', () => {
      const n = prompt('Your display name:', st.name || '');
      if (n !== null) { setName(n.trim()); draw(); }
    });
    app.querySelector('#exp').addEventListener('click', () => {
      const blob = new Blob([exportProgress()], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `rtlforge-progress-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
    app.querySelector('#imp').addEventListener('change', async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try { importProgress(await f.text()); toast(`${icon('check', 16)} Progress imported`); draw(); }
      catch (err) { toast(`${icon('alert', 16)} ${esc(err.message)}`); }
    });
    app.querySelector('#rst').addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Reset all progress?', body: `All of ${esc(st.name || 'this learner')}'s XP, solved problems, badges, streak and saved code will go back to zero. Tip: use Export first if you want a backup.`, ok: 'Yes, reset everything', danger: true });
      if (!ok) return;
      resetProgress();
      draw();
      toast(`${icon('reset', 16)} Progress reset — every problem is unsolved again`);
    });
  };
  draw();
}
