// Play-along helpers: bars of a passage, the other hand as a backing, a simple teacher part from the harmony.
import { Passage, PNote, StaffP, barLen, measures, onsets, totalBeats } from './passage';
import type { SeqEv } from './audio';
import { P, midi, pc, key as keyOf, diatonic, chordTones } from './music';

/** Options a learner can turn on for an at-tempo passage. All off by default. */
export interface Along {
  /** The stave you play (0 = top, 1 = bottom); the app plays the other one. Unset: play everything written. */
  hand?: 0 | 1;
  /** A simple teacher part: a bass note on each chord root, or block chords. */
  duet?: 'bass' | 'chords';
  /** Repeat bars `from` to `to` (0-based, inclusive) until stopped. */
  loop?: boolean; from?: number; to?: number;
  /** Wait for me: no beat, the cursor waits on each note until it is played. */
  wait?: boolean;
}
export const alongOn = (o: Along | undefined) => !!o && (o.hand != null || !!o.duet || !!o.loop || !!o.wait);

/** Bars in a passage, counting a pickup as a bar. */
export const barCount = (p: Passage) => Math.max(1, Math.ceil(Math.max(...p.staves.map((s) => totalBeats(s.notes))) / barLen(p.time) - 1e-6));
/** True when the passage opens with a pickup (a hidden lead-in rest). */
export const hasPickup = (p: Passage) => !!p.staves[0].notes[0]?.hidden;

/** Bars `from` to `to` (0-based, inclusive) as a passage of their own. */
export function sliceBars(p: Passage, from: number, to: number): Passage {
  const n = barCount(p); from = Math.max(0, Math.min(n - 1, from)); to = Math.max(from, Math.min(n - 1, to));
  if (from === 0 && to === n - 1) return p;
  const bl = barLen(p.time);
  const staves: StaffP[] = p.staves.map((st) => {
    const ms = measures(st.notes, bl).slice(from, to + 1);
    const notes: PNote[] = ms.flat().map(({ n }) => ({ ...n, repStart: undefined, repEnd: undefined }));
    if (!notes.length) notes.push({ p: [], d: bl * (to - from + 1), rest: true });
    const last = notes[notes.length - 1]; if (last.tie) notes[notes.length - 1] = { ...last, tie: undefined };
    // a slur cut in half by the section edge is dropped so the score stays tidy
    let open = -1; notes.forEach((x, i) => { if (x.slur === 'start') open = i; else if (x.slur === 'end') { if (open < 0) notes[i] = { ...x, slur: undefined }; open = -1; } });
    if (open >= 0) notes[open] = { ...notes[open], slur: undefined };
    return { ...st, notes };
  });
  return { ...p, staves, harm: p.harm?.slice(from, to + 1) };
}

/** The staves you do not play, as music for the app to play along. */
export function otherHand(p: Passage, hand: 0 | 1): SeqEv[] {
  return onsets(p).filter((o) => o.staff !== hand && p.staves[o.staff].clef !== 'percussion').map((o) => ({ t: o.t, d: o.d * 0.95, midis: o.midis }));
}

const QSYM: [RegExp, string][] = [[/^maj7$/, 'maj7'], [/^(m7|min7|-7)$/, 'min7'], [/^(ø7?|m7b5)$/, 'hdim7'], [/^(°7|dim7)$/, 'dim7'], [/^7$/, 'dom7'], [/^(m|min|-)$/, 'min'], [/^(°|dim)$/, 'dim'], [/^(\+|aug)$/, 'aug'], [/^$/, 'maj']];
/** A chord symbol (C, Am, G7, F#m7, Bb/D…) as pitches: root and quality. Null when it cannot be read. */
export function parseSym(sym: string): { root: number; tones: number[] } | null {
  const m = /^([A-G])(#|b)?([^/]*)(?:\/([A-G](?:#|b)?))?$/.exec(sym.replace('♯', '#').replace('♭', 'b'));
  if (!m) return null;
  const q = QSYM.find(([re]) => re.test(m[3]))?.[1]; if (!q) return null;
  const root = P(m[1] + (m[2] ?? '') + '3'), tones = chordTones(root, q).map(midi);
  return { root: m[4] ? pc(midi(P(m[4] + '3'))) : pc(midi(root)), tones: tones.map(pc) };
}

export interface ChordSpan { t: number; d: number; root: number; tones: number[] }
/** The harmony of a passage, one chord at a time: written chords (harm), else chord symbols, else a guess from the melody. */
export function chordsFor(p: Passage): ChordSpan[] {
  const bl = barLen(p.time), n = barCount(p), lead = hasPickup(p) ? p.staves[0].notes[0].d : 0;
  const out: ChordSpan[] = [];
  if (p.harm?.length) p.harm.forEach((ms, b) => { if (ms.length) out.push({ t: b * bl, d: bl, root: pc(Math.min(...ms)), tones: ms.map(pc) }); });
  else {
    let t = 0; const syms: { t: number; c: { root: number; tones: number[] } }[] = [];
    for (const x of p.staves[0].notes) { if (x.sym) { const c = parseSym(x.sym); if (c) syms.push({ t, c }); } t += x.d; }
    if (syms.length) syms.forEach((s, i) => { const end = syms[i + 1]?.t ?? n * bl; out.push({ t: s.t, d: end - s.t, ...s.c }); });
    else for (let b = 0; b < n; b++) { const c = guessChord(p, b * bl, bl); if (c) out.push({ t: b * bl, d: bl, ...c }); }
  }
  // nothing sounds under the pickup's silent lead-in
  return out.map((c) => (c.t < lead ? { ...c, d: c.d - (lead - c.t), t: lead } : c)).filter((c) => c.d > 1e-6);
}
/** The diatonic chord (I, V, IV, vi, ii) that holds most of a bar's melody, by length, with the downbeat counting double. */
function guessChord(p: Passage, t0: number, len: number): { root: number; tones: number[] } | null {
  let k; try { k = keyOf(p.key); } catch { return null; }
  const notes = onsets({ ...p, staves: [p.staves[0]] }).filter((o) => o.t >= t0 - 1e-6 && o.t < t0 + len - 1e-6);
  if (!notes.length) return null;
  let best: { root: number; tones: number[] } | null = null, bestScore = -1;
  for (const deg of k.minor ? [0, 4, 3, 5, 6] : [0, 4, 3, 5, 1]) {
    const c = diatonic(k, deg), tones = chordTones(c.root, c.q).map((x) => pc(midi(x)));
    const score = notes.reduce((s, o) => s + (o.midis.some((m) => tones.includes(pc(m))) ? Math.min(o.d, t0 + len - o.t) * (Math.abs(o.t - t0) < 1e-6 ? 2 : 1) : 0), 0);
    if (score > bestScore + 1e-6) { bestScore = score; best = { root: tones[0], tones }; }
  }
  return best;
}
/** A teacher part: a low root on each chord, or a block chord in the left-hand range. */
export function duetPart(p: Passage, kind: 'bass' | 'chords'): SeqEv[] {
  return chordsFor(p).map((c) => {
    const bass = 36 + ((c.root - 36) % 12 + 12) % 12, low = bass < 41 ? bass + 12 : bass;   // E2 to D#3
    if (kind === 'bass') return { t: c.t, d: c.d * 0.95, midis: [low] };
    const up = c.tones.map((x) => 48 + ((x - 48) % 12 + 12) % 12).map((x) => (x < 52 ? x + 12 : x)).sort((a, b) => a - b);   // E3 to D#4
    return { t: c.t, d: c.d * 0.95, midis: [...new Set(up)] };
  });
}
/** Events that sound within `len` beats from `off`, moved to start at 0. A chord held across the start begins on it. */
export function clipEvents(evs: SeqEv[], off: number, len: number): SeqEv[] {
  return evs.filter((e) => e.t < off + len - 1e-6 && e.t + e.d > off + 1e-6).map((e) => { const t = Math.max(e.t, off); return { t: t - off, d: Math.min(e.t + e.d, off + len) - t, midis: e.midis }; });
}
