import { PROBLEMS, byId, trackById } from '../data/index.js';
import { getDraft, setDraft, clearDraft, recordSubmission, markViewed, isSolved, getState, level, profileId, resetProblem } from '../store.js';
import { confirmDialog } from '../ui/confirm.js';
import { icon } from '../ui/icons.js';
import { md, esc, highlight } from '../ui/md.js';
import { blockDiagram, gateSymbol, muxSymbol, dffSymbol, fsmDiagram } from '../ui/diagrams.js';
import { createEditor } from '../ui/editor.js';
import { mountWave } from '../ui/wave.js';
import { call } from '../runner.js';
import { toast, confetti } from '../ui/fx.js';
import { toBin, toHex } from '../engine/value.js';

export function renderProblem(app, id) {
  const p = byId.get(id);
  if (!p) {
    app.innerHTML = `<div class="container" style="padding:100px 0;text-align:center"><h1>Problem not found</h1><a class="btn btn-primary" href="problems.html">All problems</a></div>`;
    return;
  }
  const idx = PROBLEMS.indexOf(p);
  const prev = PROBLEMS[idx - 1], next = PROBLEMS[idx + 1];
  const track = trackById.get(p.track);
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const mod = isMac ? '⌘' : 'Ctrl';

  app.innerHTML = `
  <div class="ws">
    <div class="ws-top">
      <div class="crumb"><a href="problems.html">Problems</a><span>/</span><a href="problems.html?track=${track.id}">${track.title}</a></div>
      <h1>${String(p.n).padStart(2, '0')}. ${esc(p.title)}</h1>
      <span class="diff ${p.difficulty}">${p.difficulty}</span>
      <span id="solvedChip"></span>
      <span class="spacer"></span>
      <a class="icon-btn" ${prev ? `href="problem.html?id=${prev.id}"` : 'aria-disabled="true" style="opacity:.4"'} title="Previous problem">${icon('left', 16)}</a>
      <a class="icon-btn" ${next ? `href="problem.html?id=${next.id}"` : 'aria-disabled="true" style="opacity:.4"'} title="Next problem">${icon('right', 16)}</a>
    </div>
    <div class="ws-body" id="wsBody">
      <div class="pane left">
        <div class="tabs" id="ltabs">
          <button data-t="problem" class="on">${icon('file', 15)} Problem</button>
          <button data-t="concept">${icon('book', 15)} Concept</button>
          <button data-t="hints">${icon('bulb', 15)} Hints <span class="badge">${p.hints?.length || 0}</span></button>
          <button data-t="solution">${icon('lock', 15)} Solution</button>
        </div>
        <div class="pane-scroll" id="lbody"></div>
      </div>
      <div class="gutter" id="gx" title="Drag to resize"></div>
      <div class="right" id="right">
        <div class="ed-wrap">
          <div class="ed-bar">
            <span class="file"><i></i>top_module.v</span>
            <span class="muted" id="saved" style="font-size:12px"></span>
            <span class="spacer"></span>
            <button class="btn btn-ghost btn-xs" id="reset" title="Reset to starter code">${icon('reset', 14)} Reset</button>
            <button class="btn btn-ghost btn-sm" id="run" title="Quick run on sample tests (${mod}+Enter)">${icon('play', 14)} Run <span class="kbd">${mod}↵</span></button>
            <button class="btn btn-primary btn-sm" id="submit" title="Full grading (${mod}+S)">${icon('zap', 14)} Submit</button>
          </div>
          <div class="editor" id="editor"></div>
        </div>
        <div class="gutter" id="gy" title="Drag to resize"></div>
        <div class="res">
          <div class="tabs" id="rtabs">
            <button data-t="result" class="on">${icon('target', 15)} Result</button>
            <button data-t="wave">${icon('wave', 15)} Waveform</button>
            <button data-t="console">${icon('terminal', 15)} Console <span class="badge" id="cbadge">0</span></button>
          </div>
          <div class="res-body" id="rbody"></div>
        </div>
      </div>
    </div>
  </div>`;

  const $ = (s) => app.querySelector(s);
  const lbody = $('#lbody'), rbody = $('#rbody');
  let ltab = 'problem', rtab = 'result';
  let last = null; // last result
  let running = false;
  let preview = null;
  let waveCtl = null;

  const updateSolvedChip = () => {
    const el = $('#solvedChip');
    el.innerHTML = isSolved(p.id) ? `<span class="chip green">${icon('check', 12, 3)} Solved</span><button class="again" id="again" title="Mark unsolved and start this problem again">${icon('reset', 13)} Solve again</button>` : '';
    el.querySelector('#again')?.addEventListener('click', async () => {
      const ok = await confirmDialog({ title: 'Solve this problem again?', body: `"${esc(p.title)}" will be marked unsolved, its XP removed and the editor reset to the starter code. Submit again to earn the XP back.`, ok: 'Start again', danger: true });
      if (!ok) return;
      resetProblem(p.id);
      ed.set(p.starter);
      clearDraft(p.id);
      last = null;
      updateSolvedChip();
      renderRight();
      if (ltab === 'solution') renderLeft();
      toast(`${icon('reset', 16)} Fresh start — the problem is unsolved again`);
    });
  };
  updateSolvedChip();

  // ---------------- left pane ----------------
  function extraDiagram() {
    const d = p.diagram;
    if (!d) return '';
    let svg = '', title = 'Schematic';
    if (d.gate) svg = gateSymbol(d.gate);
    else if (d.mux) svg = muxSymbol(d.mux);
    else if (d.dff) svg = dffSymbol();
    else if (d.fsm) { svg = fsmDiagram(d.fsm); title = 'State diagram'; }
    return `<div class="card" style="margin-bottom:18px"><h4>${title}</h4><div class="diagram-box">${svg}</div></div>`;
  }
  function renderLeft() {
    if (ltab === 'problem') {
      lbody.innerHTML = `
        <div class="meta-row">
          <span class="chip green">${track.title}</span>
          <span class="chip">+${p.xp} XP</span>
          <span class="chip">${p.test.type === 'seq' ? 'Sequential' : 'Combinational'}</span>
        </div>
        <div class="prose"><p style="font-size:16px;color:var(--muted)">${esc(p.summary)}</p></div>
        <div class="task-box"><div class="lbl">${icon('target', 14)} Your task</div><div class="prose">${md(p.task)}</div></div>
        <div class="card" style="margin-bottom:18px"><h4>Module interface</h4><div class="diagram-box">${blockDiagram(p.ports)}</div>
          <table class="ports" style="margin-top:10px"><thead><tr><th>Port</th><th>Direction</th><th>Width</th></tr></thead><tbody>
          ${p.ports.map((q) => `<tr><td class="mono"><b>${q.name}</b></td><td><span class="dir ${q.dir}">${q.dir}</span></td><td class="mono">${q.w > 1 ? `[${q.w - 1}:0]` : '1 bit'}</td></tr>`).join('')}
          </tbody></table>
        </div>
        ${extraDiagram()}
        <div class="card" id="expected"><h4>Expected behaviour</h4><div class="empty" style="min-height:80px"><div class="spinner dark"></div></div></div>
        <p class="muted" style="font-size:13px;margin-top:16px">${icon('bulb', 14)} New to this topic? Read the <a href="#" data-goto="concept">Concept</a> tab first.</p>`;
      lbody.querySelector('[data-goto]').addEventListener('click', (e) => { e.preventDefault(); setLeft('concept'); });
      loadPreview();
    } else if (ltab === 'concept') {
      lbody.innerHTML = `<div class="prose"><h2>${esc(p.title)}</h2>${md(p.concept)}</div>
        <div class="card" style="margin-top:20px;background:var(--bg-soft)"><h4>Ready?</h4><p class="muted" style="margin:0 0 12px;font-size:14px">Go back to the task and write your RTL in the editor.</p><button class="btn btn-primary btn-sm" data-goto="problem">View the task ${icon('arrow', 14)}</button></div>`;
      lbody.querySelector('[data-goto]').addEventListener('click', () => setLeft('problem'));
    } else if (ltab === 'hints') {
      const hs = p.hints || [];
      lbody.innerHTML = `<div class="prose"><h2>Hints</h2><p class="muted">Try on your own first — then reveal one hint at a time.</p></div>
        ${hs.map((h, i) => `<details class="hint"><summary>Hint ${i + 1} <span class="muted">${icon('eye', 15)}</span></summary><div class="prose">${md(h)}</div></details>`).join('')}
        <div class="card" style="margin-top:18px"><h4>Debugging checklist</h4><div class="prose"><ul>
          <li>Outputs assigned inside <code>always</code> must be declared <code>reg</code>.</li>
          <li>Use <code>&lt;=</code> in clocked blocks and <code>=</code> in <code>always @(*)</code> blocks.</li>
          <li>Give every combinational output a value on every path (or use a <code>default</code>) to avoid latches.</li>
          <li>Check bit widths: the waveform shows exactly where your value diverges.</li>
        </ul></div></div>`;
    } else {
      const unlocked = isSolved(p.id) || getState().viewed[p.id];
      if (unlocked) {
        markViewed(p.id);
        lbody.innerHTML = `<div class="prose"><h2>Reference solution</h2><p class="muted">One clean way to solve it. Compare it with yours — there's usually more than one correct design.</p></div>
          <div class="prose"><pre><code>${highlight(p.solution)}</code></pre></div>
          <div style="display:flex;gap:8px"><button class="btn btn-ghost btn-sm" id="copySol">${icon('copy', 14)} Copy</button><button class="btn btn-ghost btn-sm" id="loadSol">${icon('edit', 14)} Load into editor</button></div>`;
        lbody.querySelector('#copySol').addEventListener('click', () => { navigator.clipboard?.writeText(p.solution); toast(`${icon('check', 16)} Copied to clipboard`); });
        lbody.querySelector('#loadSol').addEventListener('click', () => { if (confirm('Replace your code with the reference solution?')) ed.set(p.solution); });
      } else {
        lbody.innerHTML = `<div class="lock"><div class="ic">${icon('lock', 24)}</div><h3 style="margin-bottom:6px">Solution locked</h3>
          <p class="muted" style="max-width:340px;margin:0 auto 16px">Solve the problem to unlock it for free. Revealing it now halves the XP you can earn for this problem.</p>
          <button class="btn btn-ghost btn-sm" id="reveal">${icon('unlock', 14)} Reveal anyway</button></div>`;
        lbody.querySelector('#reveal').addEventListener('click', () => {
          if (!confirm('Reveal the solution? You will earn only half XP for this problem.')) return;
          markViewed(p.id);
          renderLeft();
        });
      }
    }
  }
  function setLeft(t) {
    ltab = t;
    $('#ltabs').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    lbody.scrollTop = 0;
    renderLeft();
  }
  $('#ltabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setLeft(b.dataset.t); });

  async function loadPreview() {
    const box = () => lbody.querySelector('#expected');
    try {
      if (!preview) preview = await call('preview', { problemId: p.id });
    } catch (e) {
      if (box()) box().innerHTML = `<h4>Expected behaviour</h4><p class="muted">Preview unavailable.</p>`;
      return;
    }
    const el = box();
    if (!el) return;
    let html = '<h4>Expected behaviour</h4>';
    if (preview.tt) {
      const { ins, outs, rows } = preview.tt;
      const f = (v) => (v.w > 4 ? toHex(v) : toBin(v));
      html += `<p class="muted" style="font-size:13px;margin:0 0 10px">Truth table of the reference design:</p><div style="overflow-x:auto"><table class="tt"><thead><tr>${ins.map((q) => `<th>${q.name}</th>`).join('')}${outs.map((q, i) => `<th class="${i ? '' : 'sep'}">${q.name}</th>`).join('')}</tr></thead><tbody>
        ${rows.map((r) => `<tr>${r.ins.map((v) => `<td>${f(v)}</td>`).join('')}${r.outs.map((v, i) => `<td class="o ${i ? '' : 'sep'}">${f(v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    } else {
      html += `<p class="muted" style="font-size:13px;margin:0 0 10px">Reference waveform on sample stimulus${p.test.type === 'seq' ? ' (inputs change on the falling edge; outputs sampled before each rising edge)' : ''}. Hover to read values.</p><div id="pvwave"></div>`;
    }
    el.innerHTML = html;
    const pw = el.querySelector('#pvwave');
    if (pw && preview.wave) {
      const w = preview.wave;
      mountWave(pw, { ...w, samples: [], legend: '<span><i style="background:#2856c4"></i>inputs</span><span><i style="background:#039855"></i>outputs</span>' });
    }
  }

  // ---------------- editor ----------------
  const owner = profileId();
  const initial = getDraft(p.id) ?? p.starter;
  let saveTimer;
  const ed = createEditor($('#editor'), initial, {
    onChange: (code) => {
      clearTimeout(saveTimer);
      $('#saved').textContent = 'editing…';
      saveTimer = setTimeout(() => { if (profileId() === owner) setDraft(p.id, code); $('#saved').textContent = 'saved'; }, 500);
    },
    onRun: () => go('run'),
    onSubmit: () => go('submit'),
  });
  $('#saved').textContent = getDraft(p.id) ? 'draft restored' : '';
  $('#reset').addEventListener('click', () => {
    if (!confirm('Reset the editor to the starter code? Your current code will be lost.')) return;
    ed.set(p.starter);
    clearDraft(p.id);
  });
  $('#run').addEventListener('click', () => go('run'));
  $('#submit').addEventListener('click', () => go('submit'));
  const keyHandler = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); go('submit'); }
  };
  window.addEventListener('keydown', keyHandler);

  // ---------------- results ----------------
  function setRight(t) {
    rtab = t;
    $('#rtabs').querySelectorAll('button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    renderRight();
  }
  $('#rtabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) setRight(b.dataset.t); });

  function errorsHtml(list, warn = false) {
    return `<div class="err-list">${list.map((e) => `<div class="err ${warn ? 'warn' : ''}" data-line="${e.line || 0}"><span class="ln">${e.line ? 'line ' + e.line : warn ? 'warn' : 'error'}</span><span>${esc(e.msg)}</span></div>`).join('')}</div>`;
  }

  function renderRight() {
    waveCtl?.destroy?.();
    waveCtl = null;
    if (running) {
      rbody.innerHTML = `<div class="empty"><div><div class="spinner dark" style="margin:0 auto 12px;width:28px;height:28px"></div>Simulating your design…</div></div>`;
      return;
    }
    if (!last) {
      rbody.innerHTML = `<div class="empty"><div><div class="ic">${icon('play', 22)}</div><b style="color:var(--ink)">Ready to simulate</b><br/>
        <span><b>Run</b> (${mod}+Enter) checks a few sample vectors · <b>Submit</b> (${mod}+S) runs the full test suite.</span></div></div>`;
      return;
    }
    const r = last;
    const out = r.output || [];
    const cb = $('#cbadge');
    cb.textContent = out.length + (r.warnings?.length || 0);
    cb.className = 'badge' + (r.errors?.length ? ' red' : '');
    if (rtab === 'console') {
      const lines = [
        ...(r.warnings || []).map((w) => `<div class="w">⚠ ${w.line ? `line ${w.line}: ` : ''}${esc(w.msg)}</div>`),
        ...out.map((o) => `<div class="${o.kind === 'err' ? 'e' : ''}"><span class="t">${String(o.t).padStart(5)}</span>${esc(o.text)}</div>`),
        ...(r.errors || []).map((e) => `<div class="e">✖ ${e.line ? `line ${e.line}: ` : ''}${esc(e.msg)}</div>`),
      ];
      rbody.innerHTML = lines.length ? `<div class="console">${lines.join('')}</div>` : `<div class="empty"><div><div class="ic">${icon('terminal', 22)}</div>No output. Use <code>$display</code> inside your module to print debug messages.</div></div>`;
      return;
    }
    if (rtab === 'wave') {
      if (!r.wave) { rbody.innerHTML = `<div class="empty">No waveform — fix the compile errors first.</div>`; return; }
      rbody.innerHTML = `<div id="wv"></div><p class="muted" style="font-size:12.5px;margin-top:10px">Drag to pan · ${mod}+scroll to zoom · red markers show cycles where your output differs from the expected one.</p>`;
      waveCtl = mountWave(rbody.querySelector('#wv'), { ...r.wave, legend: '<span><i style="background:#2856c4"></i>input</span><span><i style="background:#039855"></i>match</span><span><i style="background:#e5484d"></i>mismatch</span>' });
      return;
    }
    // result tab
    let html = '';
    if (r.status === 'compile' || r.status === 'runtime') {
      html += `<div class="verdict compile"><div class="big">${icon('alert', 24)}</div><div><h3>${r.status === 'compile' ? 'Compilation error' : 'Simulation error'}</h3><p>Fix the issue below and run again. Click an error to jump to the line.</p></div></div>`;
      html += errorsHtml(r.errors);
    } else if (r.status === 'pass') {
      const g = r.gained ? `+${r.gained} XP` : '';
      html += `<div class="verdict pass"><div class="big">${icon('check', 26, 3)}</div><div><h3>${r.mode === 'run' ? 'Sample tests passed' : 'Accepted — design verified!'}</h3><p>${r.total} / ${r.total} ${p.test.type === 'seq' ? 'cycles' : 'test vectors'} match the reference in ${r.ms.toFixed(0)} ms.${r.mode === 'run' ? ' Now hit Submit for the full test suite.' : ''}</p></div><span class="xpgain">${g}</span></div>`;
      if (r.mode === 'submit') html += `<div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px">${next ? `<a class="btn btn-primary btn-sm" href="problem.html?id=${next.id}">Next: ${esc(next.title)} ${icon('arrow', 14)}</a>` : ''}<button class="btn btn-ghost btn-sm" data-goto="solution">${icon('book', 14)} Compare with reference</button></div>`;
    } else {
      html += `<div class="verdict fail"><div class="big">${icon('x', 26, 3)}</div><div><h3>Mismatch found</h3><p>${r.mismatches} of ${r.total} ${p.test.type === 'seq' ? 'cycles' : 'vectors'} differ from the expected output. First mismatch at t = ${r.firstMismatch?.time ?? '?'}${p.test.type === 'seq' ? ` (cycle ${r.firstMismatch?.step})` : ''}.</p></div></div>`;
      html += `<div class="stat-row"><div class="stat"><b>${r.total - r.mismatches}</b><span>matching</span></div><div class="stat"><b style="color:var(--red)">${r.mismatches}</b><span>mismatches</span></div><div class="stat"><b>${(Math.floor(((r.total - r.mismatches) / Math.max(1, r.total)) * 1000) / 10).toFixed(1)}%</b><span>accuracy</span></div></div>`;
      html += `<div class="out-bars">${Object.entries(r.perOut).map(([k, n]) => `<div class="out-bar"><span class="mono">${k}</span><div class="bar ${n ? 'red' : ''}"><i style="width:${n ? Math.max(4, (n / r.total) * 100) : 100}%"></i></div><span class="mono" style="font-size:12px;color:${n ? 'var(--red)' : 'var(--g700)'}">${n ? n + ' bad' : 'OK'}</span></div>`).join('')}</div>`;
      html += `<div id="wv"></div>`;
    }
    if (r.warnings?.length) html += `<h4 style="font-size:13px;margin:16px 0 8px;color:var(--muted)">Warnings</h4>` + errorsHtml(r.warnings, true);
    rbody.innerHTML = html;
    const wv = rbody.querySelector('#wv');
    if (wv && r.wave) waveCtl = mountWave(wv, { ...r.wave, legend: '<span><i style="background:#039855"></i>match</span><span><i style="background:#e5484d"></i>mismatch</span>' });
    rbody.querySelectorAll('[data-line]').forEach((el) => el.addEventListener('click', () => ed.goto(+el.dataset.line)));
    rbody.querySelector('[data-goto]')?.addEventListener('click', () => setLeft('solution'));
  }

  async function go(mode) {
    if (running) return;
    running = true;
    $('#run').disabled = $('#submit').disabled = true;
    const btn = mode === 'run' ? $('#run') : $('#submit');
    const old = btn.innerHTML;
    btn.innerHTML = `<span class="spinner ${mode === 'run' ? 'dark' : ''}"></span> ${mode === 'run' ? 'Running' : 'Grading'}`;
    if (rtab !== 'result') setRight('result'); else renderRight();
    const code = ed.get();
    setDraft(p.id, code);
    let r;
    try {
      r = await call('check', { problemId: p.id, code, mode });
    } catch (e) {
      r = { status: 'runtime', errors: [{ msg: e.message, line: 0 }], warnings: [], output: [] };
    }
    running = false;
    btn.innerHTML = old;
    $('#run').disabled = $('#submit').disabled = false;
    r.mode = mode;
    if (mode === 'submit') {
      const before = level().n;
      const { gained, firstSolve } = recordSubmission(p.id, r);
      r.gained = gained;
      if (firstSolve) {
        confetti();
        const after = level();
        toast(after.n > before ? `${icon('trophy', 18)} Level up! You're now a ${after.title}` : `${icon('check', 18)} Solved! +${gained} XP`, 3500);
        updateSolvedChip();
      }
    }
    last = r;
    ed.markErrors((r.errors || []).filter((e) => e.line && e.src !== 'ref').map((e) => e.line));
    renderRight();
  }

  // ---------------- resizers ----------------
  const body = $('#wsBody'), right = $('#right');
  const dragX = (e) => {
    const g = $('#gx'); g.classList.add('drag');
    const rect = body.getBoundingClientRect();
    const move = (ev) => {
      const x = Math.min(Math.max(ev.clientX - rect.left, 300), rect.width - 380);
      body.style.gridTemplateColumns = `${x}px 6px 1fr`;
      waveCtl?.redraw();
    };
    const up = () => { g.classList.remove('drag'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  };
  const dragY = (e) => {
    const g = $('#gy'); g.classList.add('drag');
    const rect = right.getBoundingClientRect();
    const move = (ev) => {
      const h = Math.min(Math.max(rect.bottom - ev.clientY, 120), rect.height - 140);
      right.style.setProperty('--res-h', h + 'px');
    };
    const up = () => { g.classList.remove('drag'); window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    e.preventDefault();
  };
  $('#gx').addEventListener('pointerdown', dragX);
  $('#gy').addEventListener('pointerdown', dragY);

  renderLeft();
  renderRight();

  // multi-page: persist the draft when the learner leaves this page
  window.addEventListener('pagehide', () => {
    const code = ed.get();
    if (code !== p.starter && profileId() === owner) setDraft(p.id, code);
  });

  return () => {
    window.removeEventListener('keydown', keyHandler);
    clearTimeout(saveTimer);
    const code = ed.get();
    if (code !== p.starter && profileId() === owner) setDraft(p.id, code);
    waveCtl?.destroy?.();
    ed.view.destroy();
  };
}
