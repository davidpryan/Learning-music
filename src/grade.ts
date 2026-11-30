// Graders: pure functions, shared by drills, lessons and games.
import { CFG } from './config';
import { pc } from './music';

export const tolMs = (beatMs: number) => Math.min(CFG.timingMaxMs, Math.max(CFG.timingMinMs, CFG.timingFrac * beatMs));

/** Does a played set of notes match the expected step? `expected[0]` is the bass when `bass` is checked. */
export function matchStep(expected: number[], got: number[], octaveFree: boolean, bass = false, gotBass?: number): boolean {
  if (!octaveFree) return expected.length === got.length && [...expected].sort().join() === [...got].sort().join();
  const e = [...new Set(expected.map(pc))].sort().join(), g = [...new Set(got.map(pc))].sort().join();
  if (e !== g) return false;
  if (bass && got.length) return pc(gotBass ?? Math.min(...got)) === pc(expected[0]);
  return true;
}

export type Mark = 'ok' | 'early' | 'late' | 'wrong' | 'miss';
export interface RhythmResult { marks: Mark[]; pct: number; extras: number; deltas: number[] }
/**
 * Timing allowance for each expected note. The allowance follows the beat, but never more than 30% of the gap to the
 * nearest neighbouring note, and the search window never more than half that gap: otherwise, at a slow tempo, a tap
 * meant for one sixteenth could be counted against the next.
 */
export function windowsFor(times: number[], tol: number, minWin = 180): { tol: number; win: number }[] {
  const sorted = [...new Set(times)].sort((a, b) => a - b);
  return times.map((t) => {
    const i = sorted.indexOf(t), gap = Math.min(i > 0 ? t - sorted[i - 1] : Infinity, i < sorted.length - 1 ? sorted[i + 1] - t : Infinity);
    const tl = Math.max(CFG.timingMinMs * 0.6, Math.min(tol, 0.3 * gap));
    return { tol: tl, win: Math.max(tl, Math.min(Math.max(tol * 2.5, minWin), 0.5 * gap)) };
  });
}
/** One timing model for the whole app: the live label, the stars and the grade all use it. */
export function judgeOffset(d: number, tol: number): 'Perfect' | 'Good' | 'Early' | 'Late' {
  const ad = Math.abs(d);
  return ad <= Math.min(tol, CFG.perfectMs) ? 'Perfect' : ad <= tol ? 'Good' : d < 0 ? 'Early' : 'Late';
}
/** "On average 32 ms early, spread 41 ms": the tendency behind the counts. Null when there is too little to say. */
export function timingSummary(deltas: number[]): { mean: number; sd: number; text: string } | null {
  const d = deltas.filter((x) => Number.isFinite(x)); if (d.length < 3) return null;
  const mean = d.reduce((a, b) => a + b, 0) / d.length, sd = Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / d.length);
  const m = Math.round(Math.abs(mean)), lean = m < 10 ? 'right on the beat on average' : `on average ${m} ms ${mean < 0 ? 'early (rushing)' : 'late (dragging)'}`;
  return { mean, sd, text: `You were ${lean}, spread ${Math.round(sd)} ms.` };
}
/** Match taps to expected onsets (both in ms from the start). */
export function gradeRhythm(expected: number[], taps: number[], tol: number): RhythmResult {
  const used = new Set<number>(), marks: Mark[] = [], deltas: number[] = [];
  const w = windowsFor(expected, tol);
  for (const [k, e] of expected.entries()) {
    let best = -1, bd = Infinity;
    taps.forEach((t, i) => { const d = Math.abs(t - e); if (!used.has(i) && d < bd) { bd = d; best = i; } });
    if (best >= 0 && bd <= w[k].win) { used.add(best); const d = taps[best] - e; deltas.push(d); marks.push(bd <= w[k].tol ? 'ok' : d < 0 ? 'early' : 'late'); }
    else { marks.push('miss'); deltas.push(NaN); }
  }
  const ok = marks.filter((m) => m === 'ok').length;
  return { marks, pct: expected.length ? ok / expected.length : 0, extras: taps.length - used.size, deltas };
}

/** `free`: this note counts in any octave. */
export interface Exp { t: number; midi: number; id: string; free?: boolean }
export interface Played { t: number; midi: number }
export interface PerformResult { marks: Record<string, Mark>; pitchPct: number; rhythmPct: number; extras: number; counts: Record<Mark, number>; deltas: number[] }
/** Compare a performance to the expected notes. Pitch and rhythm are scored separately. */
export function gradePerform(expected: Exp[], played: Played[], tol: number, beatMs: number, octaveFree = false): PerformResult {
  const used = new Set<number>(), marks: Record<string, Mark> = {};
  const same = (a: number, b: number, free?: boolean) => (octaveFree || free ? pc(a) === pc(b) : a === b);
  const w = windowsFor(expected.map((e) => e.t), tol, beatMs * 0.45), deltas: number[] = [];
  let right = 0, onTime = 0;
  // Right notes first, for every expected note, and only then wrong ones: otherwise, in a chord, a missing note could
  // take a right note played for the next one and mark both wrong.
  const open: number[] = [];
  for (const [k, e] of expected.entries()) {
    const { tol: tl, win } = w[k];
    let best = -1, bd = Infinity;
    played.forEach((p, i) => { const d = Math.abs(p.t - e.t); if (!used.has(i) && same(p.midi, e.midi, e.free) && d < bd) { bd = d; best = i; } });
    if (best >= 0 && bd <= win) {
      used.add(best); right++; deltas.push(played[best].t - e.t);
      if (bd <= tl) { onTime++; marks[e.id] = 'ok'; } else marks[e.id] = played[best].t < e.t ? 'early' : 'late';
      continue;
    }
    open.push(k);
  }
  for (const k of open) {
    const e = expected[k], { tol: tl } = w[k];
    let best = -1, bd = Infinity;
    played.forEach((p, i) => { const d = Math.abs(p.t - e.t); if (!used.has(i) && d < bd) { bd = d; best = i; } });
    if (best >= 0 && bd <= tl) { used.add(best); onTime++; marks[e.id] = 'wrong'; } else marks[e.id] = 'miss';
  }
  const extras = played.length - used.size, n = expected.length || 1;
  const counts = { ok: 0, early: 0, late: 0, wrong: 0, miss: 0 } as Record<Mark, number>;
  Object.values(marks).forEach((m) => counts[m]++);
  return { marks, pitchPct: Math.max(0, right - extras) / n, rhythmPct: onTime / n, extras, counts, deltas };
}
/** Early and late differ, so a habit of rushing or dragging shows on the score. */
export const MARK_COLOR: Record<Mark, string> = { ok: '#008562', early: '#BD6110', late: '#B0306A', wrong: '#6238AC', miss: '#6f6a72' };

/**
 * Did the player keep going? Sight-reading is judged first on continuity: a bar counts as kept when something was
 * played near at least half of its notes (any pitch, within half a beat). Also the longest run of notes with nothing
 * played, in beats, and how often the player rejoined within one bar after losing the thread.
 */
export function keptGoing(expected: { t: number; bar: number }[], played: number[], beatMs: number): { bars: number; kept: number; gapBeats: number; rejoined: number; lost: number } {
  const near = (t: number) => played.some((p) => Math.abs(p - t) <= beatMs * 0.5);
  const byBar = new Map<number, boolean[]>();
  let gap = 0, worst = 0;
  const sorted = [...expected].sort((a, b) => a.t - b.t);
  sorted.forEach((e, i) => {
    const hit = near(e.t); (byBar.get(e.bar) ?? byBar.set(e.bar, []).get(e.bar)!).push(hit);
    if (hit) gap = 0; else { const next = sorted[i + 1]?.t ?? e.t + beatMs; gap += (next - e.t) / beatMs; worst = Math.max(worst, gap); }
  });
  const bars = [...byBar.keys()].sort((a, b) => a - b), ok = bars.map((b) => { const h = byBar.get(b)!; return h.filter(Boolean).length >= h.length / 2; });
  let lost = 0, rejoined = 0;
  ok.forEach((k, i) => { if (!k && (i === 0 || ok[i - 1])) { lost++; if (ok[i + 1]) rejoined++; } });
  return { bars: bars.length, kept: ok.filter(Boolean).length, gapBeats: Math.round(worst * 10) / 10, rejoined, lost };
}

/**
 * Rhythm of a phrase played back by ear, note by note. The player may pick their own speed, so the beat is fitted to
 * their playing first (least squares, first note as the anchor, held to between 2/3 and 2 times the beat heard), then
 * each note is judged with the same per-note windows as everywhere else.
 */
export function gradeByEar(beats: number[], times: number[], beatMs: number): RhythmResult & { beatMs: number; inTime: number } {
  const b = beats.map((x) => x - beats[0]), t = times.map((x) => x - times[0]);
  let num = 0, den = 0; b.forEach((x, i) => { num += x * (t[i] ?? 0); den += x * x; });
  const k = Math.min(beatMs * 2, Math.max(beatMs / 1.5, den > 0 ? num / den : beatMs));
  const r = gradeRhythm(b.map((x) => x * k), t, tolMs(k));
  return { ...r, beatMs: k, inTime: r.marks.filter((m) => m === 'ok').length };
}
/** "Rhythm: 7 of 8 notes in time, a little early": the rhythm next to the notes. */
export function byEarText(r: { marks: Mark[]; inTime: number }): string {
  const early = r.marks.filter((m) => m === 'early').length, late = r.marks.filter((m) => m === 'late').length;
  const lean = early + late === 0 ? '' : early > late * 2 ? ', some notes early' : late > early * 2 ? ', some notes late' : ', some early, some late';
  return `Rhythm: ${r.inTime} of ${r.marks.length} notes in time${lean}`;
}
