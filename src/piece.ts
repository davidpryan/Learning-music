// "Your piece": one piece you are learning, split into short sections, with accuracy kept per section
// and a working tempo that moves with how the passes go. Stored in profile.piece; nothing here touches skills.
import { PIECES, Piece } from './content/pieces';
import { State, set } from './store';
import { barCount, hasPickup } from './playalong';
import { pc } from './music';
import { onsets } from './passage';

/** What is kept for the piece. `secs` holds the last few pass accuracies (0 to 1) of each section, by section index. */
export interface PiecePlan { id: string; len: 2 | 4; bpm: number; secs: Record<string, number[]>; at?: number }

// Pieces are looked up by id, so a bigger library that keeps the same ids can be added as another source.
const sources: (() => Piece[])[] = [() => PIECES];
export function addPieceSource(f: () => Piece[]) { sources.unshift(f); }
export function allPieces(): Piece[] { const seen = new Set<string>(), out: Piece[] = []; for (const f of sources) for (const p of f()) if (!seen.has(p.id)) { seen.add(p.id); out.push(p); } return out; }
export function findPiece(id: string | undefined): Piece | undefined { if (!id) return undefined; for (const f of sources) { const p = f().find((x) => x.id === id); if (p) return p; } return undefined; }

export interface Section { i: number; from: number; to: number; label: string }
/** Sections of `len` bars. A pickup joins the first section; a lone bar left at the end joins the one before. */
export function sections(pc_: Piece, len: number): Section[] {
  const p = pc_.passage, n = barCount(p), pick = hasPickup(p) ? 1 : 0, out: Section[] = [];
  for (let b = pick; b < n; b += len) out.push({ i: out.length, from: b, to: Math.min(n - 1, b + len - 1), label: '' });
  if (!out.length) out.push({ i: 0, from: 0, to: n - 1, label: '' });
  if (pick) out[0].from = 0;
  if (out.length > 1 && out[out.length - 1].to - out[out.length - 1].from < 1 && len > 2) { out[out.length - 2].to = out[out.length - 1].to; out.pop(); }
  // bar numbers as printed: a pickup is bar 0, the first full bar is bar 1
  return out.map((s) => ({ ...s, label: barsLabel(s.from + 1 - pick, s.to + 1 - pick) }));
}
export const barsLabel = (a: number, b: number) => (a === b ? `bar ${Math.max(1, a)}` : `bars ${Math.max(1, a)}–${b}`);
/** A bar's printed number (0-based index in): with a pickup, the pickup is bar 0. */
export const barNo = (pc_: Piece, i: number) => i + (hasPickup(pc_.passage) ? 0 : 1);
export const defaultLen = (pc_: Piece): 2 | 4 => (barCount(pc_.passage) - (hasPickup(pc_.passage) ? 1 : 0) >= 8 ? 4 : 2);
/** How a section stands: the average of its last three passes, or null if not played yet. */
export function secScore(plan: PiecePlan, i: number): number | null { const a = plan.secs?.[i]; if (!a?.length) return null; const l = a.slice(-3); return l.reduce((x, y) => x + y, 0) / l.length; }
/** The section to practise next: the first not yet played, else the weakest. Null once every section is solid. */
export function weakest(plan: PiecePlan, secs: Section[]): Section | null {
  const fresh = secs.find((s) => secScore(plan, s.i) == null); if (fresh) return fresh;
  const w = [...secs].sort((a, b) => secScore(plan, a.i)! - secScore(plan, b.i)!)[0];
  return w && secScore(plan, w.i)! < STRONG ? w : null;
}
export const STRONG = 0.9, POOR = 0.6;
export const startBpm = (pc_: Piece) => Math.max(40, Math.round((pc_.passage.tempo * 0.75) / 2) * 2);
export const bpmRange = (pc_: Piece): [number, number] => [Math.max(30, Math.round(pc_.passage.tempo * 0.4)), Math.round(pc_.passage.tempo * 1.2)];
/** Adaptive tempo: a little faster after a good pass, a little slower after a poor one. */
export function nextBpm(bpm: number, acc: number, pc_: Piece): number {
  const [lo, hi] = bpmRange(pc_);
  return Math.max(lo, Math.min(hi, acc >= STRONG ? bpm + 4 : acc < POOR ? bpm - 4 : bpm));
}
/** The plan for the home card and the session: the piece, the section to work on and its tempo. */
export function pieceToday(s: State): { piece: Piece; plan: PiecePlan; sec: Section; whole: boolean } | null {
  const plan = s.profile.piece, piece = findPiece(plan?.id); if (!plan || !piece) return null;
  const secs = sections(piece, plan.len), w = weakest(plan, secs);
  return { piece, plan, sec: w ?? { i: -1, from: 0, to: barCount(piece.passage) - 1, label: 'the whole piece' }, whole: !w };
}

export function choosePiece(id: string) {
  const pc_ = findPiece(id); if (!pc_) return;
  set((s) => { if (s.profile.piece?.id === id) return; s.profile.piece = { id, len: defaultLen(pc_), bpm: startBpm(pc_), secs: {} }; });
}
export function dropPiece() { set((s) => { delete s.profile.piece; }); }
export function setSectionLen(len: 2 | 4) { set((s) => { const p = s.profile.piece; if (p && p.len !== len) { p.len = len; p.secs = {}; } }); }
/** One graded pass of a section (i = -1 is the whole piece, which is not kept per section). */
export function recordPass(i: number, acc: number) {
  set((s) => { const p = s.profile.piece; if (!p || i < 0) return; p.secs = p.secs ?? {}; const a = (p.secs[i] = p.secs[i] ?? []); a.push(Math.round(acc * 100) / 100); if (a.length > 5) a.shift(); p.at = Date.now(); });
}
/**
 * After a run of passes: move the working tempo by one step, judged on the last two passes. Only a run at the working
 * tempo moves it, so slowing down by hand to fix a bar does not drag it down. Returns the new working tempo.
 */
export function finishRun(accs: number[], at: number): number {
  let bpm = at;
  set((s) => {
    const p = s.profile.piece, pc_ = findPiece(p?.id); if (!p || !pc_) return;
    const last = accs.slice(-2), avg = last.length ? last.reduce((x, y) => x + y, 0) / last.length : 0;
    if (last.length && at === p.bpm) p.bpm = nextBpm(p.bpm, avg, pc_);
    bpm = p.bpm;
  });
  return bpm;
}
/**
 * After a loop, where the tempo moved pass by pass (nextBpm after each pass, from `at`): the working tempo becomes the
 * tempo reached, as long as the loop began at the working tempo (so a loop slowed by hand leaves it alone).
 * Returns the new working tempo.
 */
export function settleLoop(at: number, reached: number): number {
  let bpm = at;
  set((s) => {
    const p = s.profile.piece, pc_ = findPiece(p?.id); if (!p || !pc_) return;
    const [lo, hi] = bpmRange(pc_);
    if (at === p.bpm) p.bpm = Math.max(lo, Math.min(hi, Math.round(reached)));
    bpm = p.bpm;
  });
  return bpm;
}
/** Keys the piece needs on the on-screen keyboard: whole octaves around its lowest and highest notes. */
export function pieceRange(pc_: Piece): [number, number] {
  const ms = onsets(pc_.passage).flatMap((o) => o.midis); if (!ms.length) return [60, 84];
  const lo = Math.min(...ms) - pc(Math.min(...ms)); return [lo, Math.max(lo + 12, Math.max(...ms) + ((12 - pc(Math.max(...ms))) % 12))];
}
