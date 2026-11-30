// Lead sheets with a left hand: turn a melody with chord symbols into a melody plus a left-hand pattern (gen.ts
// leftHand), and cut tunes into phrases for playing by ear.
import { Key, key, Pitch, P, midi, pc, addInterval, diatonic, chordSym, intervalName, IVS, keyScale, RChord } from './music';
import { Passage, PNote, parseNotes, totalBeats, barLen } from './passage';
import { leftHand, LhStyle } from './gen';
import { Tune } from './content/tunes';

/** The left-hand patterns offered when accompanying, easiest first. */
export const ACC_STYLES: LhStyle[] = ['root', 'fifth', 'close', 'brokenFifth', 'waltz', 'alberti'];
export const STYLE_NAME: Record<string, string> = { root: 'Root notes', fifth: 'Root and fifth', close: 'Block chords', brokenFifth: 'Broken chords', waltz: 'Waltz', alberti: 'Alberti bass' };
export const STYLE_HOW: Record<string, string> = { root: 'the root of each chord, held', fifth: 'root and fifth together, held', close: 'the chord, close to your hand', brokenFifth: 'root, fifth, root, fifth', waltz: 'root, then chord, chord', alberti: 'low, high, middle, high' };
/** Styles that fit a time signature: waltz needs three beats, Alberti four. */
export const styleFits = (s: string, time: [number, number]) => (s === 'waltz' ? time[0] === 3 : s === 'alberti' ? time[0] === 4 && time[1] === 4 : time[1] !== 8 || s === 'close' || s === 'brokenFifth' || s === 'root' || s === 'fifth');
/** Styles whose V chord is voiced as a V7 (gen.ts leaves out its 5th), so the symbol should say 7. */
const SEVENTH = ['close', 'waltz', 'alberti'];

/**
 * The chord a lead sheet means by a scale degree. As diatonic(), except that in a minor key degree 7 is the major chord
 * on the lowered 7th (G in A minor, as folk tunes use it), not the diminished chord on the leading tone. V stays major.
 */
export function leadChord(k: Key, d: number, seventh = false): RChord {
  if (k.minor && d === 6) return { root: keyScale(k)[6], q: seventh ? 'dom7' : 'maj', rn: 'VII' };
  return diatonic(k, d, seventh);
}
/** "C", "Am", "G7", "F#m": root pitch class and whether it is minor. Null if it cannot be read. */
export function parseSym(sym: string): { pc: number; minor: boolean } | null {
  const m = /^([A-G])(#|b)?(m(?!aj))?/.exec(sym); if (!m) return null;
  return { pc: pc(midi(P(m[1] + (m[2] ?? '') + '4'))), minor: !!m[3] };
}
/** The scale degree (0 to 6) of a chord symbol in a key, or -1 if it is not one of the key's chords. */
export function symDegree(k: Key, sym: string): number {
  const s = parseSym(sym); if (!s) return -1;
  for (let d = 0; d < 7; d++) { const c = leadChord(k, d); if (pc(midi(c.root)) === s.pc && (c.q === 'min') === s.minor && c.q !== 'dim') return d; }
  return -1;
}
/**
 * The chords bar by bar, as scale degrees: one per bar, or two when a new chord starts half way through a bar.
 * A symbol holds until the next one. Null if a symbol is not a chord of the key.
 */
export function chordPlan(k: Key, notes: PNote[], time: [number, number]): number[][] | null {
  const bl = barLen(time), changes: { t: number; d: number }[] = []; let t = 0;
  for (const n of notes) { if (n.sym) { const d = symDegree(k, n.sym); if (d < 0) return null; changes.push({ t, d }); } t += n.d; }
  if (!changes.length) return null;
  const bars = Math.ceil(t / bl - 1e-6), at = (x: number) => [...changes].reverse().find((c) => c.t <= x + 1e-6)?.d ?? changes[0].d;
  const out: number[][] = [];
  for (let b = 0; b < bars; b++) {
    const a = at(b * bl), half = bl % 2 === 0 && time[1] === 4 ? at(b * bl + bl / 2) : a;
    out.push(half !== a ? [a, half] : [a]);
  }
  return out;
}
/** Plan from a generated lead sheet's harmony (MIDI chords per bar), so it does not depend on how chords are named. */
export function planFromHarm(k: Key, harm: number[][]): number[][] {
  return harm.map((ms) => { const r = pc(ms[0]); for (let d = 0; d < 7; d++) if (pc(midi(leadChord(k, d).root)) === r) return [d]; return [0]; });
}
/** How hard a plan is: 1 = only I and V, one per bar; 2 = IV too, or two chords in a bar; 3 = ii, iii or vi (in minor: III, VI or VII). */
export function planLevel(plan: number[][]): number {
  const all = plan.flat();
  if (all.some((d) => d === 1 || d === 2 || d === 5 || d === 6)) return 3;
  if (all.includes(3) || plan.some((b) => b.length > 1)) return 2;
  return 1;
}
const take = (notes: PNote[], beats: number): PNote[] => { const out: PNote[] = []; let t = 0; for (const n of notes) { if (t >= beats - 1e-6) break; out.push(n); t += n.d; } return out; };
/** The left hand for a plan, bar by bar, from gen.ts leftHand. The last bar ends the way leftHand ends a piece. */
export function lhFor(k: Key, plan: number[][], time: [number, number], style: LhStyle): PNote[] {
  const bl = barLen(time), out: PNote[] = [];
  plan.forEach((degs, b) => {
    const last = b === plan.length - 1, half = degs.length > 1, tm: [number, number] = half ? [time[0] / 2, time[1]] : time;
    // a dummy chord after the bar stops leftHand treating it as the final bar
    const notes = take(leftHand(k, last ? degs : [...degs, 0], tm, style), bl);
    out.push(...notes.map((n) => (b === 0 ? n : { ...n, fing: undefined })));
  });
  return out;
}
/** Rewrite chord symbols from the plan, so a V chord voiced with a 7th says so. */
export function withSyms(k: Key, notes: PNote[], plan: number[][], time: [number, number], style: string): PNote[] {
  const bl = barLen(time), name = (d: number) => { const c = leadChord(k, d, d === 4 && SEVENTH.includes(style)); return chordSym(c.root, c.q); };
  let t = 0, prev = -1;
  return notes.map((n) => {
    const b = Math.floor(t / bl + 1e-6), degs = plan[b] ?? [0], d = degs.length > 1 && t - b * bl >= bl / 2 - 1e-6 ? degs[1] : degs[0];
    t += n.d;
    // a symbol is printed where the chord changes; one that falls on a rest moves to the next note
    if (n.rest || d === prev) return { ...n, sym: undefined };
    prev = d; return { ...n, sym: name(d) };
  });
}
/** Transpose notes from one key to another of the same mode (major to major, minor to minor), keeping the spelling right, then fit them into a range. */
export function transpose(notes: PNote[], from: string, to: string, lo = 60, hi = 81): PNote[] {
  if (from === to) return notes;
  const a = key(from).tonic, b = key(to).tonic, dir = midi(b) < midi(a) ? -1 : 1, [st, se] = IVS[intervalName(a, b)] ?? [0, 0];
  const up = (p: Pitch) => addInterval(p, dir * st, dir * se);
  let out = notes.map((n) => (n.rest ? n : { ...n, p: n.p.map(up) }));
  const ms = out.flatMap((n) => n.p.map(midi));
  const shift = Math.max(...ms) > hi ? -1 : Math.min(...ms) < lo - 2 ? 1 : 0;
  if (shift) out = out.map((n) => (n.rest ? n : { ...n, p: n.p.map((p) => ({ ...p, o: p.o + shift })) }));
  return out;
}
/** A whole tune as one melody line. */
export const tuneNotes = (tn: Tune): PNote[] => parseNotes(tn.phrases.join(' '));
/** Cut the left hand to the melody's length (a pickup shortens the last bar). */
export const fitTo = (lh: PNote[], melody: PNote[]): PNote[] => take(lh, totalBeats(melody));
/** Under a pickup (the melody opens with a hidden rest) the left hand waits for the first full bar. */
function waitPickup(lh: PNote[], melody: PNote[], bl: number): PNote[] {
  if (!melody[0]?.hidden) return lh;
  let t = 0, i = 0; while (i < lh.length && t < bl - 1e-6) t += lh[i++].d;
  const rest = lh.slice(i), first = lh.find((n) => n.fing);
  // the first finger is shown on the first chord that is played
  if (first && rest[0] && !rest[0].rest) rest[0] = { ...rest[0], fing: first.fing };
  return [{ p: [], d: bl, rest: true, hidden: true }, ...rest];
}
/** Build the full two-staff passage. */
export function accompany(k: Key, melody: PNote[], plan: number[][], time: [number, number], tempo: number, style: LhStyle, title?: string): Passage {
  const mel = withSyms(k, melody, plan, time, style);
  return { key: k.name, time, tempo, title, staves: [{ clef: 'treble', notes: mel }, { clef: 'bass', notes: fitTo(waitPickup(lhFor(k, plan, time, style), mel, barLen(time)), mel) }] };
}

// ---------- phrases by ear ----------
/** `at`: where in its bar the phrase starts, in beats (a phrase after a pickup starts part way through a bar). */
export interface EarPhrase { tune: Tune; i: number; notes: PNote[]; ms: number[]; span: number; at: number }
/** Every distinct phrase of the tunes, with its notes as MIDI numbers. A pickup's hidden rest is left out of `notes`. */
export function earPhrases(tunes: Tune[]): EarPhrase[] {
  const out: EarPhrase[] = [];
  for (const tn of tunes) {
    const seen = new Set<string>(), bl = barLen(tn.time); let t = 0;
    tn.phrases.forEach((ph, i) => {
      const all = parseNotes(ph.replace(/:\S+/g, '')), lead = all[0]?.hidden ? all[0].d : 0, at = ((t + lead) % bl + bl) % bl;
      t += totalBeats(all);
      const notes = lead ? all.slice(1) : all, ms = notes.filter((n) => !n.rest).map((n) => midi(n.p[0]));
      const sig = ms.join(',') + '|' + notes.map((n) => n.d).join(','); if (seen.has(sig)) return; seen.add(sig);
      out.push({ tune: tn, i, notes, ms, span: Math.max(...ms) - Math.min(...ms), at: Math.abs(at - bl) < 1e-6 ? 0 : at });
    });
  }
  return out;
}
/** A phrase as it sits in its bars: a hidden rest in front when it starts part way through a bar. */
export const phraseInBars = (notes: PNote[], at: number): PNote[] => (at > 1e-6 ? [{ p: [], d: at, rest: true, hidden: true }, ...notes] : notes);
