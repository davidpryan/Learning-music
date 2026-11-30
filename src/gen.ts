// Generator for unseen reading material.
//
// Built the way graded sight-reading books are: each level is a set of hand positions (the hand sits on five keys,
// one finger per key), so every note comes with its finger and the phrases feel playable. Phrases have a shape: a
// question that ends away from home (a half cadence) and an answer that repeats its opening and ends on the tonic.
// Each phrase reuses one or two rhythm cells, so it can be read in chunks. Left hands climb a graded ladder: held
// notes, open fifths, close-position I-IV-V7 blocks, then broken fifths, waltz and Alberti patterns.
import { Rng, key, Key, keyScale, midi, Pitch, pick, rint, diatonic, chordSym, chordTones, mulberry } from './music';
import { Passage, PNote, StaffP } from './passage';

type Pat = number[]; // beats; negative = rest
const T3 = 1 / 3;
const P44: Record<number, Pat[]> = {
  1: [[1, 1, 1, 1], [2, 2], [2, 1, 1], [1, 1, 2], [1, 2, 1], [4]],
  2: [[3, 1], [1, 1, 1, -1], [2, -1, 1], [1, -1, 1, 1]],
  3: [[1, 0.5, 0.5, 1, 1], [0.5, 0.5, 1, 2], [1, 1, 0.5, 0.5, 1], [0.5, 0.5, 0.5, 0.5, 1, 1], [2, -2], [0.5, 0.5, 1, 0.5, 0.5, 1]],
  5: [[1.5, 0.5, 1, 1], [1.5, 0.5, 2], [1, 1, 1.5, 0.5], [2, 1.5, 0.5]],
  6: [[0.25, 0.25, 0.25, 0.25, 1, 2], [0.5, 0.25, 0.25, 1, 1, 1], [1, 0.5, 0.25, 0.25, 2], [0.5, 1, 0.5, 1, 1], [0.5, 1, 0.5, 2], [0.75, 0.25, 1, 2], [1, 0.75, 0.25, 0.75, 0.25, 1]],
  // triplets, kept out of the reading generator (which caps rhythm at level 6): only rhythm drills ask for level 8
  8: [[T3, T3, T3, 1, 1, 1], [1, T3, T3, T3, 2], [T3, T3, T3, T3, T3, T3, 2], [1, 1, T3, T3, T3, 1], [0.5, 0.5, T3, T3, T3, 2]],
};
const P34: Record<number, Pat[]> = {
  2: [[1, 1, 1], [2, 1], [3], [1, 2]],
  3: [[1, 0.5, 0.5, 1], [0.5, 0.5, 1, 1], [2, -1]],
  5: [[1.5, 0.5, 1]],
  6: [[0.25, 0.25, 0.25, 0.25, 1, 1], [0.5, 1, 0.5, 1]],
};
const P24: Record<number, Pat[]> = {
  1: [[1, 1], [2]],
  3: [[0.5, 0.5, 1], [1, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]],
  5: [[1.5, 0.5]],
  6: [[0.25, 0.25, 0.5, 1], [0.5, 0.25, 0.25, 1]],
};
const P68: Record<number, Pat[]> = { 5: [[1.5, 1.5], [0.5, 0.5, 0.5, 1.5], [1, 0.5, 1.5], [1.5, 1, 0.5], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5], [1, 0.5, 1, 0.5], [3]] };
/** Rhythm vocabulary allowed at each level (a cap on the tables above): dotted rhythms wait for level 6, sixteenths for 7. */
const RCAP: Record<number, number> = { 1: 1, 2: 2, 3: 3, 4: 3, 5: 3, 6: 5, 7: 6, 8: 6 };
export function patterns(level: number, time: [number, number]): Pat[] {
  const src = time[1] === 8 ? P68 : time[0] === 3 ? P34 : time[0] === 2 && time[1] === 4 ? P24 : P44;
  const out: Pat[] = [];
  for (const l of Object.keys(src).map(Number)) if (l <= level) out.push(...src[l]);
  return out.length ? out : (src[Math.min(...Object.keys(src).map(Number))] ?? P44[1]);
}
const barBeats = (time: [number, number]) => (time[0] * 4) / time[1];
const finalBar = (time: [number, number]): Pat => [barBeats(time)];

export type LhStyle = 'none' | 'root' | 'fifth' | 'close' | 'brokenFifth' | 'waltz' | 'alberti';
export interface LevelSpec { keys: string[]; times: [number, number][]; lo: number; hi: number; leap: number; bars: number[]; tempo: number; mode: 'rh' | 'onehand' | 'rhythm' | 'five' | 'alt' | 'held' | 'broken' | 'lead'; positions: string[]; lh: LhStyle[]; pickup: number; name: string }
/**
 * The ladder, staged as RCM and LCME sight-reading tests stage it: one position before two, keys before rhythms,
 * minor keys and simple hands together before 6/8 and dotted rhythms.
 */
export const LEVELS: Record<number, LevelSpec> = {
  1: { name: 'Right hand in C position', keys: ['C'], times: [[4, 4]], lo: 60, hi: 67, leap: 1, bars: [4], tempo: 60, mode: 'rh', positions: ['tonic'], lh: ['none'], pickup: 0 },
  2: { name: 'Either hand, C and G positions', keys: ['C', 'G'], times: [[4, 4], [3, 4]], lo: 48, hi: 74, leap: 2, bars: [4], tempo: 60, mode: 'onehand', positions: ['tonic'], lh: ['none'], pickup: 0 },
  3: { name: 'Rhythm only', keys: ['C'], times: [[4, 4], [3, 4]], lo: 71, hi: 71, leap: 0, bars: [4], tempo: 66, mode: 'rhythm', positions: ['tonic'], lh: ['none'], pickup: 0 },
  4: { name: 'Five-finger positions, C, G, F and Middle C', keys: ['C', 'G', 'F'], times: [[4, 4], [3, 4], [2, 4]], lo: 0, hi: 0, leap: 4, bars: [4, 8], tempo: 66, mode: 'five', positions: ['tonic', 'middleC'], lh: ['none'], pickup: 0 },
  5: { name: 'Minor keys, a position shift, simple hands together', keys: ['C', 'G', 'F', 'Am', 'Dm'], times: [[4, 4], [3, 4], [2, 4]], lo: 55, hi: 79, leap: 4, bars: [8], tempo: 69, mode: 'alt', positions: ['tonic', 'dominant'], lh: ['root', 'fifth'], pickup: 0 },
  6: { name: 'Dotted rhythms, 6/8, chords in the left hand', keys: ['C', 'G', 'F', 'D', 'Bb', 'Am', 'Dm', 'Em', 'Gm'], times: [[4, 4], [3, 4], [6, 8]], lo: 55, hi: 81, leap: 5, bars: [8], tempo: 72, mode: 'held', positions: ['tonic', 'dominant'], lh: ['fifth', 'close'], pickup: 0.3 },
  7: { name: 'More keys, sixteenths, broken left hands', keys: ['C', 'G', 'F', 'D', 'Bb', 'A', 'Eb', 'E', 'Ab', 'Am', 'Dm', 'Em', 'Gm', 'Bm', 'Cm'], times: [[4, 4], [3, 4], [6, 8]], lo: 55, hi: 84, leap: 7, bars: [8, 16], tempo: 80, mode: 'broken', positions: ['tonic', 'dominant'], lh: ['brokenFifth', 'waltz', 'alberti', 'close'], pickup: 0.3 },
  8: { name: 'Lead sheets', keys: ['C', 'G', 'F', 'D', 'Bb', 'A', 'Eb', 'E', 'Ab', 'Am', 'Dm', 'Em', 'Gm', 'Bm', 'Cm'], times: [[4, 4], [3, 4]], lo: 60, hi: 81, leap: 7, bars: [8, 16], tempo: 80, mode: 'lead', positions: ['tonic', 'dominant'], lh: ['none'], pickup: 0.2 },
};
/** Harmony per bar (scale degree of each bar's chord): a question that ends on V, then an answer that ends on I. */
const SKEL: Record<number, number[]> = { 1: [0], 2: [0, 4], 4: [0, 4, 0, 0], 8: [0, 3, 0, 4, 0, 3, 4, 0], 16: [0, 3, 0, 4, 0, 3, 4, 0, 5, 3, 0, 4, 0, 3, 4, 0] };
const mod7 = (d: number) => ((d % 7) + 7) % 7;
/** Scale degree index (0 = tonic in octave 4) to a pitch. In minor, the 7th is raised over a V chord. */
export function degPitch(k: Key, d: number, raise7 = false): Pitch {
  const s = keyScale(k)[mod7(d)], p = { ...s, o: s.o + Math.floor(d / 7) };
  if (k.minor && raise7 && mod7(d) === 6) p.a += 1;
  return p;
}
const recent: number[] = [];
/** The tonic as a degree index near middle C, so positions sit where a beginner's hands do. */
const tonicDeg = (k: Key) => (midi(k.tonic) > 69 ? -7 : 0);

/** A hand position: five consecutive scale degrees starting at `d0`, one finger per key. */
export interface Position { d0: number; hand: 'rh' | 'lh' }
/** Finger for a degree inside a position: the right thumb takes the lowest key, the left little finger does. */
export const fingerFor = (pos: Position, d: number) => (pos.hand === 'rh' ? d - pos.d0 + 1 : 5 - (d - pos.d0));
function positionsFor(k: Key, kinds: string[], hand: 'rh' | 'lh'): Position[] {
  const t = tonicDeg(k) + (hand === 'lh' ? -7 : 0), out: Position[] = [];
  for (const kind of kinds) {
    if (kind === 'tonic') out.push({ d0: t, hand });
    // the dominant position: five notes from the 5th up (right hand) or from the 5th below the tonic (left hand)
    if (kind === 'dominant') out.push({ d0: hand === 'rh' ? (midi(degPitch(k, t + 8)) <= 81 ? t + 4 : t - 3) : t + 4, hand });
    // Middle C position: both thumbs share middle C. Only in C major, where it is taught.
    if (kind === 'middleC' && k.name === 'C') out.push(hand === 'rh' ? { d0: 0, hand } : { d0: -4, hand });
  }
  return out.length ? out : [{ d0: t, hand }];
}

export interface GenOpts { key?: string; time?: [number, number]; bars?: number; hand?: 'rh' | 'lh'; mode?: LevelSpec['mode']; tempo?: number; lo?: number; hi?: number; lh?: LhStyle; pickup?: boolean }
export function genRhythm(level: number, r: Rng, bars: number, time: [number, number]): PNote[] {
  const pats = patterns(level, time), out: PNote[] = [];
  // two cells, reused, so the line can be read in groups
  // the triplet level is for practising triplets, so its main cell always has them
  const A0 = level >= 8 ? pick(r, P44[8]) : pick(r, pats), B0 = pick(r, pats);
  // 12/8 is two bars of 6/8 cells side by side; 2/2 (cut time) reads 4/4 rhythms with the half note as the beat
  const cell = (): Pat => (time[0] === 12 ? [...pick(r, P68[5]), ...pick(r, P68[5])] : pick(r, pats));
  const A = time[0] === 12 ? cell() : A0, B = time[0] === 12 ? cell() : B0;
  for (let b = 0; b < bars; b++) {
    let pat = b === bars - 1 && bars > 1 ? finalBar(time) : [A, B, A, cell()][b % 4];
    if (b === 0 && pat[0] < 0) pat = pats[0];
    for (const d of pat) out.push(d < 0 ? { p: [], d: -d, rest: true } : { p: [{ l: 6, a: 0, o: 4 }], d, tup: Math.abs(d - T3) < 1e-6 || undefined });
  }
  return out;
}

/** The bar plan: which bars copy which (so the answer repeats the question), and which bar is a cadence. */
function plan(bars: number): { copyOf: (number | null)[]; half: number[]; final: number } {
  const copyOf: (number | null)[] = Array(bars).fill(null);
  const half: number[] = [];
  if (bars === 4) { copyOf[2] = 0; half.push(1); }
  else if (bars >= 8) for (let h = 0; h < bars; h += 8) { copyOf[h + 4] = h; copyOf[h + 5] = h + 1; half.push(h + 3); if (h > 0) { copyOf[h] = 0; copyOf[h + 1] = 1; } }
  return { copyOf, half, final: bars - 1 };
}

export function genPhrase(level: number, r: Rng, o: GenOpts = {}): Passage {
  const lv = Math.min(8, Math.max(1, level)), L = LEVELS[lv];
  let mode = o.mode ?? L.mode;
  const time = o.time ?? pick(r, L.times), bars = o.bars ?? pick(r, L.bars), kname = o.key ?? pick(r, L.keys), k = key(kname);
  const tempo = o.tempo ?? L.tempo, bl = barBeats(time);
  if (mode === 'rhythm') return { key: 'C', time, tempo, staves: [{ clef: 'percussion', notes: genRhythm(Math.max(lv, 1), r, bars, time) }] };
  // level 5 two-hand phrases: hands take turns, or a held left hand under the melody
  if (mode === 'alt' && !o.mode && r() < 0.5) mode = 'held';
  const skel = SKEL[bars] ?? Array.from({ length: bars }, (_, i) => (i === bars - 1 ? 0 : [0, 3, 4, 5][i % 4]));
  const pats = patterns(RCAP[lv] ?? lv, time);
  const oneHand = mode === 'rh' || mode === 'onehand' || mode === 'five';
  const lhMel = oneHand && mode !== 'rh' && (o.hand ? o.hand === 'lh' : r() < 0.4);
  const hand: 'rh' | 'lh' = lhMel ? 'lh' : 'rh';
  // Hand positions for the melody: one position up to level 4, a second (with a shift between phrase halves) after.
  const posList = positionsFor(k, lv <= 2 ? ['tonic'] : L.positions, hand);
  const posA = pick(r, posList), posB = lv >= 5 && posList.length > 1 && bars >= 8 && r() < 0.6 ? posList.find((p) => p.d0 !== posA.d0) ?? posA : posA;
  const posAt = (b: number) => (b >= bars / 2 ? posB : posA);
  const D = (pos: Position) => [0, 1, 2, 3, 4].map((i) => pos.d0 + i);
  const leap = Math.max(1, Math.min(4, L.leap));
  // rhythm cells: A for opening bars, B for the next, C ending the question on a longer note
  const longEnd = pats.filter((p) => p[p.length - 1] >= Math.min(2, bl / 2) && p.every((x) => x > 0));
  for (let attempt = 0; attempt < 40; attempt++) {
    const A = pick(r, pats.filter((p) => p[0] > 0).length ? pats.filter((p) => p[0] > 0) : pats), B = pick(r, pats), C = longEnd.length ? pick(r, longEnd) : finalBar(time);
    const { copyOf, half, final } = plan(bars);
    const barNotes: { d: number; dur: number; rest?: boolean }[][] = [];
    let prev = posA.d0 + pick(r, [0, 2, 4]), lastMove = 0, bad = false;
    for (let b = 0; b < bars; b++) {
      const pos = posAt(b), dset = D(pos), inD = (d: number) => dset.includes(d);
      if (copyOf[b] != null && barNotes[copyOf[b]!]) {
        // repeat an earlier bar, moved into the current position if the hand has shifted
        const src = barNotes[copyOf[b]!], shift = pos.d0 - posAt(copyOf[b]!).d0;
        barNotes.push(src.map((n) => ({ ...n, d: n.d + shift }))); const last = [...src].reverse().find((n) => !n.rest); if (last) prev = last.d + shift; continue;
      }
      if (!inD(prev)) prev = dset.reduce((a, c) => (Math.abs(c - prev) < Math.abs(a - prev) ? c : a), dset[0]);
      const pat = b === final ? finalBar(time) : half.includes(b) ? C : b % 2 === 0 ? A : B;
      const root = skel[b], ct = [root, root + 2, root + 4].map(mod7);
      const out: { d: number; dur: number; rest?: boolean }[] = []; let t = 0, rep = 0;
      pat.forEach((dur, j) => {
        if (dur < 0) { out.push({ d: prev, dur: -dur, rest: true }); t += -dur; return; }
        const lastInBar = j === pat.length - 1;
        let d = prev;
        if (b === final && lastInBar) d = dset.filter((x) => mod7(x) === mod7(tonicDeg(k))).sort((a, c) => Math.abs(a - prev) - Math.abs(c - prev))[0] ?? prev;
        else if (half.includes(b) && lastInBar) { const v = dset.filter((x) => [4, 6, 1].includes(mod7(x - tonicDeg(k)))); d = v.sort((a, c) => Math.abs(a - prev) - Math.abs(c - prev))[0] ?? prev; }
        else if (!(b === 0 && j === 0)) {
          const strong = Math.abs(t) < 1e-6 || Math.abs(t - bl / 2) < 1e-6;
          const cands = dset.filter((x) => Math.abs(x - prev) <= leap);
          const chordC = cands.filter((x) => ct.includes(mod7(x - tonicDeg(k))) && x !== prev);
          // gap-fill: after a leap, step back the other way
          const dir = Math.abs(lastMove) > 1 ? -Math.sign(lastMove) : lastMove && r() < 0.65 ? Math.sign(lastMove) : r() < 0.5 ? 1 : -1;
          const step = inD(prev + dir) ? prev + dir : inD(prev - dir) ? prev - dir : prev;
          if (Math.abs(lastMove) > 1) d = step;
          else if (strong && chordC.length && r() < 0.6) d = chordC.sort((a, c) => Math.abs(a - prev) - Math.abs(c - prev))[Math.min(chordC.length - 1, Math.floor(r() * 2))];
          else if (leap === 1 && rep < 1 && r() < 0.2) d = prev;
          else d = step;
        }
        rep = d === prev ? rep + 1 : 0; if (rep > 2) bad = true;
        lastMove = d - prev; prev = d; out.push({ d, dur }); t += dur;
      });
      barNotes.push(out);
    }
    if (bad) continue;
    // Melody to notes, with fingering: the finger is printed at the start of each position and wherever the hand moves.
    const mel: PNote[] = []; const barOf: number[] = [];
    let lastPos: Position | null = null;
    barNotes.forEach((bn, b) => {
      const pos = posAt(b);
      bn.forEach((n) => {
        barOf.push(b);
        if (n.rest) { mel.push({ p: [], d: n.dur, rest: true }); return; }
        const showF = lv <= 2 || !lastPos || lastPos.d0 !== pos.d0;
        mel.push({ p: [degPitch(k, n.d, skel[b] === 4)], d: n.dur, fing: showF ? [fingerFor(pos, n.d)] : undefined });
        lastPos = pos;
      });
    });
    // a dynamic at the start from level 5, and a contrast for the answer of an 8-bar phrase
    if (lv >= 5) { const first = mel.find((n) => !n.rest); if (first) first.dyn = pick(r, ['mf', 'p', 'f']); if (bars >= 8) { const i = barOf.indexOf(bars / 2); const n = mel.slice(i).find((x) => !x.rest); if (n && first) n.dyn = first.dyn === 'p' ? 'mf' : 'p'; } }
    const down = (n: PNote): PNote => (n.rest ? n : { ...n, p: n.p.map((p) => ({ ...p, o: p.o - 1 })) });
    const restBar = (): PNote => ({ p: [], d: bl, rest: true });
    let staves: StaffP[];
    if (oneHand && hand === 'rh') staves = [{ clef: 'treble', notes: mel }];
    else if (oneHand) staves = [{ clef: 'bass', notes: mel }];
    else if (mode === 'alt') {
      const rhN: PNote[] = [], lhN: PNote[] = [];
      for (let b = 0; b < bars; b++) {
        const seg = mel.filter((_, i) => barOf[i] === b), left = Math.floor(b / 2) % 2 === 1;
        if (left) { lhN.push(...seg.map(down).map((n, i) => (i === 0 && !n.rest && n.fing ? { ...n, fing: [6 - n.fing[0]] } : n))); rhN.push(restBar()); } else { rhN.push(...seg); lhN.push(restBar()); }
      }
      staves = [{ clef: 'treble', notes: rhN }, { clef: 'bass', notes: lhN }];
    } else if (mode === 'lead') {
      const seen = new Set<number>();
      const notes = mel.map((n, i) => { if (seen.has(barOf[i])) return n; seen.add(barOf[i]); const c = diatonic(k, skel[barOf[i]]); return { ...n, sym: chordSym(c.root, c.q) }; });
      staves = [{ clef: 'treble', notes }];
      const harm = skel.map((deg) => { const c = diatonic(k, deg); const root = { ...c.root, o: midi({ ...c.root, o: 4 }) > 65 ? 3 : 4 }; return chordTones(root, c.q).map(midi); });
      return withPickup({ key: kname, time, tempo, staves, harm }, r, o, L, k);
    } else {
      const style: LhStyle = o.lh ?? pick(r, L.lh.filter((s) => s !== 'waltz' || time[0] === 3).filter((s) => s !== 'alberti' || time[0] === 4).length ? L.lh.filter((s) => s !== 'waltz' || time[0] === 3).filter((s) => s !== 'alberti' || time[0] === 4) : ['close']);
      staves = [{ clef: 'treble', notes: mel }, { clef: 'bass', notes: leftHand(k, skel, time, style) }];
    }
    return withPickup({ key: kname, time, tempo, staves }, r, o, L, k);
  }
  return genPhrase(Math.max(1, level - 1), r, o);
}

/**
 * The left hand, by style. Chords stay close to the C3 area and move as little as possible: I in root position,
 * IV as a 6/4 (keeping the shared note), V7 with the 5th left out, as class-piano courses teach.
 */
export function leftHand(k: Key, skel: number[], time: [number, number], style: LhStyle): PNote[] {
  const bl = barBeats(time), out: PNote[] = [], t0 = tonicDeg(k) - 7;
  const P = (d: number, raise = false) => degPitch(k, d, raise);
  // the three primary chords as close voicings around the tonic below middle C (degree offsets from t0)
  // degree 7 is only used by minor-key lead sheets, as the major chord on the lowered 7th: root position, just below the tonic
  const voice = (deg: number): number[] => (deg === 0 ? [0, 2, 4] : deg === 3 ? [0, 3, 5] : deg === 4 ? [-1, 3, 4] : deg === 5 ? [-2, 0, 2] : deg === 6 ? [-1, 1, 3] : [deg, deg + 2, deg + 4]);
  const rootOf = (deg: number) => (deg <= 2 ? deg : deg - 7);
  skel.forEach((deg, b) => {
    const raise = deg === 4, last = b === skel.length - 1;
    const root = t0 + rootOf(deg), fifth = root + 4, ch = voice(deg).map((x) => P(t0 + x, raise));
    const pitchesRoot = [P(root, raise)], pitchesFifth = [P(root, raise), P(fifth, raise)];
    if (style === 'none') { out.push({ p: [], d: bl, rest: true }); return; }
    if (style === 'root' || last && style !== 'close') { out.push({ p: style === 'fifth' ? pitchesFifth : pitchesRoot, d: bl, fing: b === 0 ? (style === 'fifth' ? [5, 1] : [5]) : undefined }); return; }
    if (style === 'fifth') { out.push({ p: pitchesFifth, d: bl, fing: b === 0 ? [5, 1] : undefined }); return; }
    if (style === 'close') {
      if (time[1] === 8) out.push({ p: ch, d: 1.5 }, { p: ch, d: 1.5 });
      else if (bl === 3) out.push({ p: ch, d: 3 });
      else out.push({ p: ch, d: bl / 2 }, { p: ch, d: bl / 2 });
      if (b === 0) out[out.length - (time[1] === 8 || bl === 4 ? 2 : 1)].fing = [5, 3, 1];
      return;
    }
    if (style === 'brokenFifth') {
      if (time[1] === 8) for (let i = 0; i < 6; i++) out.push({ p: [P([root, fifth, root + 7][i % 3], raise)], d: 0.5 });
      else for (let i = 0; i < bl; i++) out.push({ p: [P(i % 2 ? fifth : root, raise)], d: 1 });
      if (b === 0) out[out.length - (time[1] === 8 ? 6 : bl)].fing = [5];
      return;
    }
    if (style === 'waltz') { out.push({ p: [P(root, raise)], d: 1 }, { p: ch.slice(1), d: 1 }, { p: ch.slice(1), d: 1 }); if (b === 0) out[out.length - 3].fing = [5]; return; }
    if (style === 'alberti') {
      const [lo, mid, hi] = ch;
      for (let i = 0; i < bl * 2; i++) out.push({ p: [[lo, hi, mid, hi][i % 4]], d: 0.5 });
      if (b === 0) out[out.length - bl * 2].fing = [5];
    }
  });
  return out;
}

/** Sometimes start with a pickup: a one-beat lead-in (from level 6), with the last bar shortened to match. */
function withPickup(p: Passage, r: Rng, o: GenOpts, L: LevelSpec, k: Key): Passage {
  const want = o.pickup ?? r() < L.pickup;
  if (!want || p.time[1] === 8) return p;
  const bl = barBeats(p.time);
  const staves = p.staves.map((st, si) => {
    const notes = [...st.notes], last = notes[notes.length - 1];
    if (!last || last.d < 2) return null;
    notes[notes.length - 1] = { ...last, d: last.d - 1 };
    if (si === 0) {
      // the lead-in note: the dominant just below the first note, a step or a fourth away
      const first = notes.find((n) => !n.rest);
      const lead = first ? { ...degPitch(k, tonicDeg(k) - 3), o: degPitch(k, tonicDeg(k) - 3).o + (midi(first.p[0]) - midi(degPitch(k, tonicDeg(k) - 3)) > 9 ? 1 : 0) } : degPitch(k, tonicDeg(k) - 3);
      return [{ p: [], d: bl - 1, rest: true, hidden: true }, { p: [lead], d: 1 }, ...notes] as PNote[];
    }
    return [{ p: [], d: bl, rest: true, hidden: true }, ...notes] as PNote[];
  });
  if (staves.some((s) => !s)) return p;
  return { ...p, staves: p.staves.map((st, i) => ({ ...st, notes: staves[i]! })) };
}
/** A fresh seed that has not been used in the last 50 generations. */
export function freshSeed(): number { let s = 0; do { s = (Math.random() * 2 ** 31) | 0; } while (recent.includes(s)); recent.push(s); if (recent.length > 50) recent.shift(); return s; }
export const seeded = (seed: number) => mulberry(seed);
export { rint };
