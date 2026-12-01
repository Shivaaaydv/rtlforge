import { PROBLEMS, TRACKS, byId, problemsOf } from './data/index.js';

const KEY = 'rtlforge.v1';
const listeners = new Set();

const blank = () => ({ name: '', solved: {}, attempts: {}, viewed: {}, activity: {}, history: [], created: Date.now() });

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return blank();
    return { ...blank(), ...JSON.parse(raw) };
  } catch { return blank(); }
}
let state = load();

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage unavailable */ }
  for (const f of listeners) f(state);
}
export const onChange = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const getState = () => state;

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// ---- drafts ----
export function getDraft(id) {
  try { return localStorage.getItem(`rtlforge.draft.${id}`); } catch { return null; }
}
export function setDraft(id, code) {
  try { localStorage.setItem(`rtlforge.draft.${id}`, code); } catch { /* ignore */ }
}
export function clearDraft(id) {
  try { localStorage.removeItem(`rtlforge.draft.${id}`); } catch { /* ignore */ }
}

// ---- submissions ----
export function recordSubmission(id, result) {
  const p = byId.get(id);
  const pass = result.status === 'pass';
  state.attempts[id] = (state.attempts[id] || 0) + 1;
  const d = today();
  state.activity[d] = (state.activity[d] || 0) + 1;
  state.history.unshift({ id, status: result.status, at: Date.now() });
  state.history = state.history.slice(0, 60);
  let gained = 0;
  if (pass && !state.solved[id]) {
    gained = state.viewed[id] ? Math.round(p.xp / 2) : p.xp;
    state.solved[id] = { at: Date.now(), xp: gained, attempts: state.attempts[id] };
  }
  save();
  return { gained, firstSolve: gained > 0 };
}
export function markViewed(id) {
  if (!state.viewed[id]) { state.viewed[id] = Date.now(); save(); }
}
export function setName(n) { state.name = n.slice(0, 40); save(); }

// ---- derived ----
export function xp() { return Object.values(state.solved).reduce((s, v) => s + (v.xp || 0), 0); }
const TITLES = ['Logic Novice', 'Gate Apprentice', 'RTL Trainee', 'Junior RTL Engineer', 'RTL Engineer', 'Senior RTL Engineer', 'Design Lead', 'Principal Engineer', 'Silicon Architect'];
export function level(x = xp()) {
  // level n requires 40*n*(n-1)/2 XP → grows gently
  let n = 1;
  while (20 * n * (n + 1) <= x) n++;
  const base = 20 * (n - 1) * n, next = 20 * n * (n + 1);
  return { n, title: TITLES[Math.min(n - 1, TITLES.length - 1)], base, next, pct: Math.round(((x - base) / (next - base)) * 100) };
}
export function streak() {
  let s = 0;
  const d = new Date();
  // allow today to be empty (streak continues from yesterday)
  const key = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  if (!state.activity[key(d)]) d.setDate(d.getDate() - 1);
  while (state.activity[key(d)]) { s++; d.setDate(d.getDate() - 1); }
  return s;
}
export const isSolved = (id) => !!state.solved[id];
export const status = (id) => (state.solved[id] ? 'done' : state.attempts[id] ? 'tried' : 'new');
export function trackProgress(tid) {
  const ps = problemsOf(tid);
  const done = ps.filter((p) => state.solved[p.id]).length;
  return { done, total: ps.length, pct: ps.length ? Math.round((done / ps.length) * 100) : 0 };
}
export function nextUnsolved() {
  return PROBLEMS.find((p) => !state.solved[p.id]) || PROBLEMS[0];
}

export function badges() {
  const solved = Object.keys(state.solved);
  const hard = solved.filter((id) => byId.get(id)?.difficulty === 'Hard').length;
  const tp = (t) => trackProgress(t).pct === 100;
  const firstTry = Object.values(state.solved).filter((s) => s.attempts === 1).length;
  return [
    { id: 'first', title: 'First Silicon', desc: 'Solve your first problem', on: solved.length >= 1, icon: 'zap' },
    { id: 'ten', title: 'Tape-Out Ten', desc: 'Solve 10 problems', on: solved.length >= 10, icon: 'cpu' },
    { id: 'gates', title: 'Gatekeeper', desc: 'Finish Foundations', on: tp('basics'), icon: 'cell' },
    { id: 'clock', title: 'Clock Master', desc: 'Finish Sequential Logic', on: tp('seq'), icon: 'clock' },
    { id: 'fsm', title: 'State Whisperer', desc: 'Finish all FSMs', on: tp('fsm'), icon: 'fsm' },
    { id: 'soc', title: 'SoC Architect', desc: 'Finish Real-World SoC Blocks', on: tp('soc'), icon: 'chip' },
    { id: 'hard', title: 'Hard Hitter', desc: 'Solve 5 Hard problems', on: hard >= 5, icon: 'trophy' },
    { id: 'clean', title: 'First-Pass Yield', desc: '10 solves on the first submit', on: firstTry >= 10, icon: 'target' },
    { id: 'streak', title: 'On Fire', desc: '7-day practice streak', on: streak() >= 7, icon: 'flame' },
    { id: 'all', title: 'Full Chip', desc: `Solve all ${PROBLEMS.length} problems`, on: solved.length === PROBLEMS.length, icon: 'star' },
  ];
}

export function exportProgress() {
  const drafts = {};
  for (const p of PROBLEMS) { const d = getDraft(p.id); if (d) drafts[p.id] = d; }
  return JSON.stringify({ app: 'rtlforge', version: 1, state, drafts }, null, 2);
}
export function importProgress(text) {
  const data = JSON.parse(text);
  if (data.app !== 'rtlforge' || !data.state) throw new Error('Not an RTLForge progress file');
  state = { ...blank(), ...data.state };
  for (const [id, code] of Object.entries(data.drafts || {})) setDraft(id, code);
  save();
}
export function resetProgress() {
  for (const p of PROBLEMS) clearDraft(p.id);
  state = blank();
  save();
}
export { TRACKS };
