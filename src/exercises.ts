// The exercise catalog: 27 generators. Each returns a Question that the shared Runner can ask and grade.
import {
  Rng, Pitch, P, midi, pc, di, fromDi, label, pname, pretty, addInterval, IVS, ivLong, intervalName, SCALES, scale, key, Key, allKeys, keyLabel,
  QUAL, INV, chordTones, chordSym, diatonic, rnMap, voicing, DEG, SOLF, pick, rint, shuffle, enharmonicLabel, isBlack, LETTERS,
} from './music';
import { Passage, PNote, onsets, parseNotes } from './passage';
import type { ScoreSpec } from './notation';
import { playSeq, SeqEv, Timbre, click, playNote, now, earTimbre } from './audio';
import { genPhrase, genRhythm, LEVELS, patterns } from './gen';
import { MARKINGS, MARK_SETS } from './content/markings';
import { PIECES } from './content/pieces';
import { pieceById } from './content/library';
import { get, set as setState } from './store';
import type { LhStyle } from './gen';
import { ACC_STYLES, STYLE_NAME, STYLE_HOW, styleFits, chordPlan, planFromHarm, planLevel, tuneNotes, transpose, accompany, earPhrases, EarPhrase, phraseInBars } from './leadsheet';
import { TUNES, LEAD_TUNES, isMinor } from './content/tunes';

export interface VizSpec { kind: 'wave' | 'spectrum' | 'env'; patch: Record<string, number>; seq?: string }
export interface Slot { label: string; choices: string[]; value: string; scores?: ScoreSpec[]; viz?: VizSpec[] }
/** A recipe check: one measured feature of the learner's sound must fall inside a range. */
export interface MatchCheck { say: string; test: (p: Record<string, number>) => boolean }
export type Answer =
  | { kind: 'steps'; steps: number[][]; octaveFree: boolean; bass?: boolean; alt?: Slot[]; rhythm?: StepRhythm }
  | { kind: 'slots'; slots: Slot[] }
  | ({ kind: 'rhythm'; passage: Passage; tempo: number; visual: boolean } & PerfOpts)
  | ({ kind: 'perform'; passage: Passage; expect?: Passage; tempo: number; tempoKey?: string } & PerfOpts)
  | { kind: 'match'; target: Record<string, number>; start: Record<string, number>; ctls: string[]; seq: string; view: 'wave' | 'spectrum' | 'env' | 'none'; showTarget: boolean; tolK: number; checks?: MatchCheck[]; example?: boolean; limit?: Record<string, number> }
  | { kind: 'pattern'; target: (number | null)[]; pitches: number[]; base: number; patch: Record<string, number>; stepSec: number }
  | { kind: 'panel'; skin: 'row' | 'sliders' | 'menu'; ctls: string[]; labels: Record<string, string>; target: string; up: boolean; start: Record<string, number>; seq: string };
/**
 * Options for at-tempo exercises. `backing`: music the app plays along (beats from the first note). `clicks`: which
 * metronome clicks sound after the count-in (all, beats 2 and 4, beat 1 only, every other bar, none). `listen`: play
 * the rhythm first (default for rhythms with no notation). `pads`: two tap pads, left hand and right hand.
 */
export interface PerfOpts { backing?: SeqEv[]; clicks?: 'all' | '24' | '1' | 'gaps' | 'none'; listen?: boolean; pads?: boolean; /** the left hand (second staff) counts in any octave */ lhFree?: boolean }
/**
 * Rhythm for a phrase played back note by note: each note's onset in beats from the first, and the beat it was heard at.
 * 'show': graded and shown, but only the notes decide the answer, and not with a microphone. 'need': it counts.
 */
export interface StepRhythm { beats: number[]; beatMs: number; mode: 'show' | 'need' }
export interface Question {
  prompt: string; sub?: string; score?: ScoreSpec; viz?: VizSpec; kb?: number[]; play?: () => number;
  answer: Answer; item: string; explain: string; reveal?: ScoreSpec; kbRange?: [number, number];
  /** Played once the question is answered: the right answer resolving to the tonic, and after a miss, your answer first for comparison. `given` = the choices picked. */
  after?: (ok: boolean, given?: string[]) => number | void;
  /** Called once when the question is answered, right or wrong (not for candidates that were never asked). */
  answered?: (ok: boolean) => void;
}
export interface ParamDef { key: string; label: string; type: 'multi' | 'select' | 'bool' | 'num'; options?: [string | number, string][]; min?: number; max?: number; step?: number }
export interface ExDef { id: string; name: string; track: 'theory' | 'rhythm' | 'reading' | 'ear' | 'synth'; blurb: string; target: number; params: ParamDef[]; defaults: Record<string, any>; gen: (p: any, r: Rng) => Question }

// ---------- helpers ----------
type Clef = 'treble' | 'bass';
const free = (notes: PNote[], clef: Clef = 'treble', keyName = 'C'): ScoreSpec => ({ passage: { key: keyName, time: [4, 4], tempo: 80, free: true, staves: [{ clef, notes }] }, showTime: false });
const whole = (ps: Pitch[]): PNote => ({ p: ps, d: 4 });
const RANGES: Record<string, Record<Clef, [number, number] | string[]>> = {
  landmarks: { treble: ['C4', 'G4'], bass: ['F3', 'C4'] },
  low: { treble: ['C4', 'D4', 'E4', 'F4', 'G4'], bass: ['C3', 'D3', 'E3', 'F3', 'G3'] },
  staff: { treble: [30, 38], bass: [18, 26] },
  ledger: { treble: [26, 42], bass: [14, 30] },
  wide: { treble: [28, 40], bass: [16, 28] },
};
function natural(r: Rng, clef: Clef, range: string): Pitch {
  const R = RANGES[range]?.[clef] ?? RANGES.staff[clef];
  if (typeof R[0] === 'string') return P(pick(r, R as string[]));
  return fromDi(rint(r, R[0] as number, R[1] as number));
}
const timbre = (_p?: any): Timbre => earTimbre(get().profile.settings.timbre, !!get().profile.settings.earVariety);
/**
 * The way home from a note to the tonic, by scale step (as Functional Ear Trainer does): degrees 1 to 4 fall to the
 * tonic below, 5 to 7 rise to the tonic above. A chromatic note first moves to its nearest scale tone.
 */
export function resolution(m: number, tonic: number, scaleSemis: number[]): number[] {
  const rel = (((m - tonic) % 12) + 12) % 12, base = m - rel, out = [m];
  let i = scaleSemis.indexOf(rel);
  if (i < 0) { const up = scaleSemis.findIndex((x) => x > rel); i = rel >= 6 ? (up < 0 ? 7 : up) : Math.max(0, scaleSemis.filter((x) => x < rel).length - 1); out.push(i === 7 ? base + 12 : base + scaleSemis[i]); }
  if (i <= 3) for (let j = i - 1; j >= 0; j--) out.push(base + scaleSemis[j]);
  else { for (let j = i + 1; j < 7; j++) out.push(base + scaleSemis[j]); if (i < 7) out.push(base + 12); }
  return out;
}
const line = (ms: number[], t0 = 0, step = 0.42): SeqEv[] => ms.map((m, i) => ({ t: t0 + i * step, d: i === ms.length - 1 ? 1.2 : step, midis: [m] }));
const cadence = (k: Key): SeqEv[] => [0, 3, 4, 0].map((d, i) => ({ t: i, d: i === 3 ? 1.6 : 0.95, midis: voicing(diatonic(k, d)) }));
const ROOTS = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], ROOTS_ACC = ['Db', 'Eb', 'F#', 'Ab', 'Bb'];
const VAL_NAME: Record<string, string> = { 4: 'Whole', 3: 'Dotted half', 2: 'Half', 1.5: 'Dotted quarter', 1: 'Quarter', 0.5: 'Eighth', 0.25: 'Sixteenth' };
const BEATS: Record<string, string> = { 4: '4', 3: '3', 2: '2', 1.5: '1½', 1: '1', 0.5: '½', 0.25: '¼' };
/** The smallest whole-octave keyboard that holds these notes, so keys stay as wide as possible on a phone. */
const kbFor = (ms: number[]): [number, number] => { const lo = 12 * Math.floor(Math.min(...ms) / 12); return [lo, Math.max(lo + 12, 12 * Math.ceil(Math.max(...ms) / 12))]; };
const CLEF_KB: Record<string, Record<Clef, [number, number]>> = { ledger: { treble: [57, 84], bass: [36, 64] }, other: { treble: [60, 84], bass: [36, 60] } };
function pickChord(r: Rng, p: any): { root: Pitch; q: string; inv: number } {
  const roots = [...ROOTS, ...(p.acc ? ROOTS_ACC : [])];
  for (let i = 0; i < 60; i++) {
    const q = pick(r, p.quals as string[]), root = P(pick(r, roots) + '4');
    const inv = Math.min(pick(r, p.invs as number[]), QUAL[q].iv.length - 1);
    if (chordTones(root, q).every((t) => Math.abs(t.a) <= 1)) return { root, q, inv };
  }
  return { root: P('C4'), q: 'maj', inv: 0 };
}
const placeChord = (c: { root: Pitch; q: string; inv: number }, clef: Clef): Pitch[] => {
  const root = { ...c.root, o: clef === 'treble' ? 4 : c.root.l <= 2 ? 3 : 2 };
  const t = chordTones(root, c.q, c.inv); return clef === 'treble' && midi(t[0]) > 69 ? t.map((x) => ({ ...x, o: x.o - 1 })) : t;
};
const invText = (inv: number) => (inv ? `, ${INV[inv].toLowerCase()}` : '');
function rnPool(k: Key, kinds: string[]): string[] {
  const out: string[] = [];
  if (kinds.includes('triads')) for (let d = 0; d < 7; d++) out.push(diatonic(k, d).rn);
  if (kinds.includes('sevenths')) for (let d = 0; d < 7; d++) out.push(diatonic(k, d, true).rn);
  if (!k.minor && kinds.includes('secondary')) out.push('V7/V', 'V7/ii', 'V7/vi', 'V7/IV');
  if (!k.minor && kinds.includes('borrowed')) out.push('iv', '♭VI', '♭VII', '♭III');
  return out;
}
const PROGS: Record<string, string[][]> = {
  basic: [['I', 'IV', 'V', 'I'], ['I', 'V', 'I'], ['I', 'IV', 'I', 'V'], ['I', 'V', 'IV', 'I']],
  pop: [['I', 'V', 'vi', 'IV'], ['I', 'vi', 'IV', 'V'], ['vi', 'IV', 'I', 'V'], ['ii', 'V', 'I'], ['I', 'IV', 'vi', 'V'], ['I', 'iii', 'IV', 'V']],
  minor: [['i', 'iv', 'V', 'i'], ['i', 'VI', 'III', 'V'], ['i', 'iv', 'i', 'V']],
  chromatic: [['I', 'V7/V', 'V', 'I'], ['I', 'V7/vi', 'vi', 'IV'], ['I', 'iv', 'I', 'V'], ['I', '♭VII', 'IV', 'I'], ['I', 'V7/IV', 'IV', 'V'], ['I', '♭VI', '♭VII', 'I']],
};
const degLabel = (i: number) => `${DEG[i]} · ${SOLF[i]}`;
const CHROM: Record<number, string> = { 1: '♭2', 3: '♭3', 6: '♯4', 8: '♭6', 10: '♭7' };
const keyOpts = (minor = false): [string, string][] => allKeys(minor, 7).map((k) => [k, keyLabel(k)]);
const IV_OPTS: [string, string][] = Object.keys(IVS).filter((n) => n !== 'P1' && +n.slice(1) <= 8).map((n) => [n, ivLong(n)]);
const QUAL_OPTS: [string, string][] = Object.keys(QUAL).map((q) => [q, QUAL[q].name]);
const CLEF_OPTS: [string, string][] = [['treble', 'Treble'], ['bass', 'Bass']];
const LEVEL_OPTS = (lo: number, hi: number): [number, string][] => Array.from({ length: hi - lo + 1 }, (_, i) => [lo + i, 'Level ' + (lo + i)]);

// ---------- the catalog ----------
export const EX: Record<string, ExDef> = {};
const def = (d: ExDef) => { EX[d.id] = d; };

def({
  id: 'T1', name: 'Note identification', track: 'theory', blurb: 'A note on the staff: play or name it.', target: 3000,
  params: [{ key: 'clefs', label: 'Clefs', type: 'multi', options: CLEF_OPTS }, { key: 'range', label: 'Range', type: 'select', options: [['landmarks', 'Landmark notes'], ['low', 'C to G'], ['staff', 'On the staff'], ['wide', 'Staff plus one ledger line'], ['ledger', 'Ledger lines']] }, { key: 'acc', label: 'Sharps and flats', type: 'bool' }],
  defaults: { clefs: ['treble'], range: 'staff', acc: false },
  gen(p, r) {
    const clef = pick(r, p.clefs as Clef[]), n = natural(r, clef, p.range);
    if (p.acc && r() < 0.5) n.a = r() < 0.5 ? 1 : -1;
    if ((n.l === 2 || n.l === 6) && n.a === 1) n.a = 0; if ((n.l === 3 || n.l === 0) && n.a === -1) n.a = 0;
    const letters = LETTERS.map((l) => pretty(l + (n.a === 1 ? '#' : n.a === -1 ? 'b' : '')));
    const choices = n.a ? [...LETTERS.map((l) => pretty(l)), ...letters] : LETTERS.map((l) => pretty(l));
    return {
      prompt: 'Play or name this note', score: free([whole([n])], clef), kbRange: p.range === 'low' || p.range === 'landmarks' ? kbFor([midi(n)]) : (CLEF_KB[p.range === 'ledger' ? 'ledger' : 'other'][clef]),
      answer: { kind: 'steps', steps: [[midi(n)]], octaveFree: false, alt: [{ label: 'Note', choices, value: pretty(pname(n)) }] },
      item: `${clef}:${pname(n, true)}`, explain: `${label(n, true)} on the ${clef} staff`,
    };
  },
});
def({
  id: 'T2', name: 'Keyboard identification', track: 'theory', blurb: 'A highlighted key: name it.', target: 3000,
  params: [{ key: 'black', label: 'Black keys', type: 'bool' }], defaults: { black: true },
  gen(p, r) {
    let m = rint(r, 48, 71); while (!p.black && isBlack(m)) m = rint(r, 48, 71);
    const all = Array.from({ length: 12 }, (_, i) => 60 + i).filter((x) => p.black || !isBlack(x)).map(enharmonicLabel);
    return { prompt: 'Which key is highlighted?', kb: [m], kbRange: [48, 72], answer: { kind: 'slots', slots: [{ label: 'Key', choices: all, value: enharmonicLabel(m) }] }, item: 'key:' + pc(m), explain: enharmonicLabel(m) };
  },
});
def({
  id: 'T3', name: 'Key signature identification', track: 'theory', blurb: 'A key signature: name the key.', target: 3000,
  params: [{ key: 'maxAcc', label: 'Most sharps or flats', type: 'num', min: 0, max: 7, step: 1 }, { key: 'kinds', label: 'Signatures', type: 'select', options: [['both', 'Sharps and flats'], ['sharps', 'Sharps only'], ['flats', 'Flats only']] }, { key: 'mode', label: 'Ask for', type: 'select', options: [['major', 'Major key'], ['minor', 'Minor key'], ['both', 'Either']] }],
  defaults: { maxAcc: 7, kinds: 'both', mode: 'major' },
  gen(p, r) {
    const minor = p.only ? /m$/.test(p.only) : p.mode === 'minor' || (p.mode === 'both' && r() < 0.5);
    const pool = p.only ? allKeys(minor, 7) : allKeys(minor, p.maxAcc, p.kinds), k = p.only ?? pick(r, pool);
    return {
      prompt: `Which ${minor ? 'minor' : 'major'} key has this signature?`, score: free([], pick(r, ['treble', 'bass'] as Clef[]), k),
      answer: { kind: 'slots', slots: [{ label: 'Key', choices: pool.map(keyLabel), value: keyLabel(k) }] }, item: 'sig:' + k, explain: keyLabel(k),
    };
  },
});
def({
  id: 'T4', name: 'Note value identification', track: 'theory', blurb: 'A note or rest: name it or count its beats.', target: 3000,
  params: [{ key: 'values', label: 'Values', type: 'multi', options: Object.keys(VAL_NAME).map((v) => [+v, VAL_NAME[v]] as [number, string]).sort((a, b) => b[0] - a[0]) }, { key: 'rests', label: 'Include rests', type: 'bool' }, { key: 'ask', label: 'Ask for', type: 'select', options: [['name', 'Name'], ['beats', 'Beats in 4/4']] }],
  defaults: { values: [4, 2, 1], rests: false, ask: 'name' },
  gen(p, r) {
    const v = pick(r, p.values as number[]), rest = !!p.rests && r() < 0.4;
    const vals = (p.values as number[]).slice().sort((a, b) => b - a);
    const nm = (x: number) => (p.ask === 'beats' ? BEATS[x] : VAL_NAME[x] + (rest ? ' rest' : ' note'));
    return {
      prompt: p.ask === 'beats' ? `How many quarter-note beats does this ${rest ? 'rest' : 'note'} last?` : `What is this ${rest ? 'rest' : 'note'} called?`,
      score: free([{ p: rest ? [] : [P('B4')], d: v, rest }]), answer: { kind: 'slots', slots: [{ label: p.ask === 'beats' ? 'Beats' : 'Name', choices: vals.map(nm), value: nm(v) }] },
      item: `val:${v}${rest ? 'r' : ''}`, explain: `${VAL_NAME[v]} ${rest ? 'rest' : 'note'}: ${BEATS[v]} beat${v === 1 ? '' : 's'}`,
    };
  },
});
def({
  id: 'T5', name: 'Measure completion', track: 'theory', blurb: 'A measure is missing beats: choose the note that fills it.', target: 6000,
  params: [{ key: 'times', label: 'Time signatures', type: 'multi', options: [['4/4', '4/4'], ['3/4', '3/4'], ['2/4', '2/4'], ['6/8', '6/8']] }, { key: 'level', label: 'Rhythm vocabulary', type: 'select', options: LEVEL_OPTS(1, 6) }],
  defaults: { times: ['4/4', '3/4'], level: 2 },
  gen(p, r) {
    const ts = pick(r, p.times as string[]), time = ts.split('/').map(Number) as [number, number];
    const pats = (time[0] === 2 ? [[1, 1], [2], [1, 0.5, 0.5], [0.5, 0.5, 1]] : patterns(Math.max(p.level, time[1] === 8 ? 5 : time[0] === 3 ? 2 : 1), time)).filter((x) => x.every((d) => d > 0) && x.length > 1);
    const pat = [...pick(r, pats)], miss = pat.splice(rint(r, 0, pat.length - 1), 1)[0];
    const vals = [4, 3, 2, 1.5, 1, 0.5, 0.25];
    return {
      prompt: `This ${ts} measure is incomplete. Which note fills it?`,
      score: { passage: { key: 'C', time, tempo: 80, staves: [{ clef: 'treble', notes: pat.map((d) => ({ p: [P('B4')], d })) }] }, showTime: true },
      answer: { kind: 'slots', slots: [{ label: 'Missing note', choices: vals.map((v) => VAL_NAME[v]), value: VAL_NAME[miss] }] }, item: `fill:${ts}:${miss}`, explain: `${VAL_NAME[miss]} note (${BEATS[miss]} beat${miss === 1 ? '' : 's'})`,
    };
  },
});
function pickInterval(r: Rng, p: any, down = false): { a: Pitch; b: Pitch; iv: string; clef: Clef } {
  for (let i = 0; i < 80; i++) {
    const clef = pick(r, (p.clefs ?? ['treble']) as Clef[]), iv = pick(r, p.ivs as string[]), a = natural(r, clef, 'staff');
    if (p.acc && r() < 0.3) a.a = r() < 0.5 ? 1 : -1;
    const [s, h] = IVS[iv], b = down ? addInterval(a, -s, -h) : addInterval(a, s, h);
    const R = RANGES.ledger[clef] as [number, number];
    if (Math.abs(b.a) <= 1 && di(b) >= R[0] && di(b) <= R[1]) return { a, b, iv, clef };
  }
  return { a: P('C4'), b: P('G4'), iv: 'P5', clef: 'treble' };
}
def({
  id: 'T6', name: 'Interval identification', track: 'theory', blurb: 'Two written notes: name the interval.', target: 3000,
  params: [{ key: 'ivs', label: 'Intervals', type: 'multi', options: IV_OPTS }, { key: 'clefs', label: 'Clefs', type: 'multi', options: CLEF_OPTS }, { key: 'form', label: 'Shown as', type: 'select', options: [['melodic', 'One after the other'], ['harmonic', 'Stacked'], ['both', 'Either']] }, { key: 'numbers', label: 'Number only (2nd, 3rd…)', type: 'bool' }, { key: 'acc', label: 'Sharps and flats', type: 'bool' }],
  defaults: { ivs: ['M2', 'M3', 'P4', 'P5', 'M6', 'M7', 'P8'], clefs: ['treble'], form: 'both', numbers: false, acc: false },
  gen(p, r) {
    const { a, b, iv, clef } = pickInterval(r, p), harm = p.form === 'harmonic' || (p.form === 'both' && r() < 0.5);
    const nm = (n: string) => (p.numbers ? ivLong(n).split(' ').slice(1).join(' ') : ivLong(n));
    const choices = [...new Set((p.ivs as string[]).map(nm))];
    return {
      prompt: 'What interval is this?', score: free(harm && iv !== 'P1' ? [whole([a, b])] : [whole([a]), whole([b])], clef),
      answer: { kind: 'slots', slots: [{ label: 'Interval', choices, value: nm(iv) }] }, item: 'iv:' + iv, explain: `${ivLong(intervalName(a, b))}: ${label(a)} to ${label(b)}`,
    };
  },
});
def({
  id: 'T7', name: 'Interval construction', track: 'theory', blurb: 'A note and an interval name: play the second note.', target: 6000,
  params: [{ key: 'ivs', label: 'Intervals', type: 'multi', options: IV_OPTS }, { key: 'dir', label: 'Direction', type: 'select', options: [['up', 'Above'], ['down', 'Below'], ['both', 'Either']] }, { key: 'clefs', label: 'Clefs', type: 'multi', options: CLEF_OPTS }],
  defaults: { ivs: ['M2', 'M3', 'P4', 'P5', 'M6', 'M7', 'P8'], dir: 'up', clefs: ['treble'] },
  gen(p, r) {
    const down = p.dir === 'down' || (p.dir === 'both' && r() < 0.5), { a, b, iv, clef } = pickInterval(r, p, down);
    return {
      prompt: `Play the note a ${ivLong(iv).toLowerCase()} ${down ? 'below' : 'above'} ${label(a)}`, score: free([whole([a])], clef), kbRange: kbFor([midi(a), midi(b)]),
      answer: { kind: 'steps', steps: [[midi(b)]], octaveFree: false }, item: `ivc:${iv}${down ? 'd' : ''}`, explain: label(b, true), reveal: free([whole([a]), whole([b])], clef),
    };
  },
});
def({
  id: 'T8', name: 'Scale construction', track: 'theory', blurb: 'A tonic and scale type: play the scale.', target: 14000,
  params: [{ key: 'types', label: 'Scale types', type: 'multi', options: Object.keys(SCALES).map((s) => [s, SCALES[s].name]) }, { key: 'tonics', label: 'Tonics', type: 'multi', options: ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'F', 'Bb', 'Eb', 'Ab', 'Db'].map((t) => [t, pretty(t)]) }, { key: 'dir', label: 'Direction', type: 'select', options: [['up', 'Up'], ['down', 'Down']] }],
  defaults: { types: ['major'], tonics: ['C', 'G', 'F'], dir: 'up' },
  gen(p, r) {
    const type = pick(r, p.types as string[]), t = P(pick(r, p.tonics as string[]) + '4');
    if (midi(t) > 66) t.o = 3;
    let s = [...scale(t, type), { ...t, o: t.o + 1 }]; if (p.dir === 'down') s = s.reverse();
    return {
      prompt: `Play the ${label(t)} ${SCALES[type].name.toLowerCase()} scale, ${p.dir === 'down' ? 'down' : 'up'} one octave`, kbRange: kbFor(s.map(midi)),
      answer: { kind: 'steps', steps: s.map((x) => [midi(x)]), octaveFree: true }, item: `scale:${type}:${pname(t)}`, explain: s.map((x) => label(x)).join(' '), reveal: free(s.map((x) => ({ p: [x], d: 1 }))),
    };
  },
});
const CHORD_PARAMS: ParamDef[] = [{ key: 'quals', label: 'Chord types', type: 'multi', options: QUAL_OPTS }, { key: 'invs', label: 'Inversions', type: 'multi', options: [[0, 'Root position'], [1, '1st inversion'], [2, '2nd inversion'], [3, '3rd inversion']] }, { key: 'acc', label: 'Sharp and flat roots', type: 'bool' }];
def({
  id: 'T9', name: 'Chord identification', track: 'theory', blurb: 'A written chord: give root, quality and inversion.', target: 5000,
  params: [...CHORD_PARAMS, { key: 'clefs', label: 'Clefs', type: 'multi', options: CLEF_OPTS }], defaults: { quals: ['maj', 'min'], invs: [0], acc: false, clefs: ['treble'] },
  gen(p, r) {
    const c = pickChord(r, p), clef = pick(r, p.clefs as Clef[]), tones = placeChord(c, clef);
    const roots = [...ROOTS, ...(p.acc ? ROOTS_ACC : [])].map(pretty);
    const slots: Slot[] = [{ label: 'Root', choices: roots, value: pretty(pname(c.root)) }, { label: 'Quality', choices: (p.quals as string[]).map((q) => QUAL[q].name), value: QUAL[c.q].name }];
    if (p.invs.length > 1) slots.push({ label: 'Inversion', choices: (p.invs as number[]).map((i) => INV[i]), value: INV[c.inv] });
    return { prompt: 'Name this chord', score: free([whole(tones)], clef), answer: { kind: 'slots', slots }, item: `chord:${c.q}:${c.inv}`, explain: `${chordSym(c.root, c.q, c.inv)} (${QUAL[c.q].name.toLowerCase()}${invText(c.inv)})` };
  },
});
def({
  id: 'T10', name: 'Chord construction', track: 'theory', blurb: 'A chord symbol: play it.', target: 6000, params: CHORD_PARAMS, defaults: { quals: ['maj', 'min'], invs: [0], acc: false },
  gen(p, r) {
    const c = p.fixed ? { root: P(p.fixed.root + '4'), q: p.fixed.q as string, inv: 0 } : pickChord(r, p), tones = placeChord(c, 'treble'), ms = tones.map(midi);
    return {
      prompt: `Play ${chordSym(c.root, c.q)}${invText(c.inv)}`, sub: c.inv ? `Lowest note: ${label(tones[0])}` : QUAL[c.q].name, kbRange: [48, 72],
      answer: { kind: 'steps', steps: [ms], octaveFree: true, bass: (p.invs as number[]).some((i) => i > 0) }, item: `chordc:${c.q}:${c.inv}`, explain: tones.map((t) => label(t)).join(' – '), reveal: free([whole(tones)]),
    };
  },
});
def({
  id: 'T11', name: 'Roman numeral analysis', track: 'theory', blurb: 'A chord in a stated key: give its numeral.', target: 5000,
  params: [{ key: 'keys', label: 'Keys', type: 'multi', options: [...keyOpts(), ...keyOpts(true)] }, { key: 'kinds', label: 'Chords', type: 'multi', options: [['triads', 'Diatonic triads'], ['sevenths', 'Diatonic sevenths'], ['secondary', 'Secondary dominants'], ['borrowed', 'Borrowed chords']] }],
  defaults: { keys: ['C', 'G', 'F'], kinds: ['triads'] },
  gen(p, r) {
    const k = key(pick(r, p.keys as string[])); let pool = rnPool(k, p.kinds); if (!pool.length) pool = rnPool(k, ['triads']);
    const rn = pick(r, pool), c = rnMap(k)[rn], tones = placeChord({ root: c.root, q: c.q, inv: 0 }, 'treble');
    return {
      prompt: `In ${keyLabel(k.name)}, which chord is this?`, score: free([whole(tones)], 'treble', k.name),
      answer: { kind: 'slots', slots: [{ label: 'Numeral', choices: pool, value: rn }] }, item: `rn:${rn}`, explain: `${rn}: ${chordSym(c.root, c.q)}`,
    };
  },
});
def({
  id: 'T12', name: 'Progression building', track: 'theory', blurb: 'A numeral sequence in a key: play each chord.', target: 20000,
  params: [{ key: 'keys', label: 'Keys', type: 'multi', options: [...keyOpts(), ...keyOpts(true)] }, { key: 'set', label: 'Progressions', type: 'select', options: [['basic', 'I, IV and V'], ['pop', 'Common four-chord'], ['minor', 'Minor key'], ['chromatic', 'Secondary and borrowed']] }],
  defaults: { keys: ['C', 'G', 'F'], set: 'basic' },
  gen(p, r) {
    let k = key(pick(r, p.keys as string[])); const set = p.set as string;
    if (set === 'minor' && !k.minor) k = key('Am'); if (set !== 'minor' && k.minor) k = key('C');
    const prog = pick(r, PROGS[set] ?? PROGS.basic), map = rnMap(k), cs = prog.map((rn) => map[rn]);
    return {
      prompt: `In ${keyLabel(k.name)}, play: ${prog.join(' – ')}`, sub: 'One chord at a time, any octave', kbRange: [48, 72],
      answer: { kind: 'steps', steps: cs.map((c) => chordTones({ ...c.root, o: 4 }, c.q).map(midi)), octaveFree: true }, item: `prog:${prog.join('-')}`, explain: cs.map((c) => chordSym(c.root, c.q)).join(' – '),
    };
  },
});

// ---------- reading ----------
def({
  id: 'R1', name: 'Rhythm reading', track: 'reading', blurb: 'A notated rhythm: tap it with the metronome.', target: 0,
  params: [{ key: 'level', label: 'Rhythm vocabulary', type: 'select', options: [...LEVEL_OPTS(1, 6), [8, 'Triplets']] }, { key: 'bars', label: 'Bars', type: 'select', options: [[2, '2'], [4, '4'], [8, '8']] }, { key: 'time', label: 'Time signature', type: 'select', options: [['4/4', '4/4'], ['3/4', '3/4'], ['2/4', '2/4'], ['2/2', '2/2 (cut time)'], ['6/8', '6/8'], ['12/8', '12/8']] }, { key: 'swing', label: 'Swing the eighths', type: 'bool' }, { key: 'clicks', label: 'Metronome after the count-in', type: 'select', options: [['all', 'Every beat'], ['24', 'Beats 2 and 4'], ['1', 'Beat 1 only'], ['gaps', 'Every other bar'], ['none', 'None']] }, { key: 'tempo', label: 'Tempo (0 = adaptive)', type: 'num', min: 0, max: 160, step: 4 }],
  defaults: { level: 3, bars: 4, time: '4/4', tempo: 0, swing: false, clicks: 'all' },
  gen(p, r) {
    const time = String(p.time).split('/').map(Number) as [number, number], lv = Math.max(p.level, time[1] === 8 ? 5 : time[0] === 3 ? 2 : 1);
    const passage: Passage = { key: 'C', time, tempo: p.tempo || (time[1] === 2 ? 56 : 66), swing: p.swing || undefined, staves: [{ clef: 'percussion', notes: genRhythm(time[1] === 8 ? 5 : lv, r, p.bars, time) }] };
    const sub = p.clicks && p.clicks !== 'all' ? 'The click fades after the count-in: keep the beat yourself' : 'Scan it, then tap after the count-in';
    return { prompt: p.swing ? 'Tap this rhythm, swung' : 'Tap this rhythm', sub, answer: { kind: 'rhythm', passage, tempo: p.tempo || 0, visual: true, clicks: p.clicks }, item: `rhythm:${lv}${p.swing ? ':sw' : ''}`, explain: 'Rhythm reading' };
  },
});
const readQ = (passage: Passage, p: any, level: number, prompt: string, expect?: Passage): Question => ({
  prompt, sub: 'Scan first. Keep going, even after a mistake.', kbRange: kbFor(onsets(expect ?? passage).flatMap((o) => o.midis)),
  answer: { kind: 'perform', passage, expect, tempo: p.tempo || 0, tempoKey: 'L' + level }, item: `read:${level}`, explain: 'Reading at tempo',
});
def({
  id: 'R2', name: 'One-hand phrase', track: 'reading', blurb: 'An unseen melody: play it at tempo after a count-in.', target: 0,
  params: [{ key: 'level', label: 'Level', type: 'select', options: LEVEL_OPTS(1, 7) }, { key: 'hand', label: 'Hand', type: 'select', options: [['any', 'Either'], ['rh', 'Right (treble)'], ['lh', 'Left (bass)']] }, { key: 'tempo', label: 'Tempo (0 = adaptive)', type: 'num', min: 0, max: 160, step: 4 }],
  defaults: { level: 1, hand: 'any', tempo: 0 },
  gen(p, r) {
    const lv = p.level as number, mode = lv <= 1 ? 'rh' : lv === 4 ? 'five' : 'onehand';
    const passage = genPhrase(lv, r, { mode, hand: p.hand === 'any' ? undefined : p.hand, bars: lv >= 5 ? 8 : undefined, key: p.key });
    return readQ(passage, p, lv, 'Play this phrase');
  },
});
def({
  id: 'R3', name: 'Two-hand phrase', track: 'reading', blurb: 'An unseen grand-staff phrase: play it at tempo.', target: 0,
  params: [{ key: 'level', label: 'Level', type: 'select', options: LEVEL_OPTS(5, 7) }, { key: 'tempo', label: 'Tempo (0 = adaptive)', type: 'num', min: 0, max: 160, step: 4 }], defaults: { level: 5, tempo: 0 },
  gen(p, r) { const lv = Math.max(5, Math.min(7, p.level)); return readQ(genPhrase(lv, r), p, lv, 'Play this phrase with both hands'); },
});
def({
  id: 'R4', name: 'Piece reading', track: 'reading', blurb: 'A real piece from the library: play it through once.', target: 0,
  params: [{ key: 'piece', label: 'Piece', type: 'select', options: [['random', 'Surprise me'], ...PIECES.map((x) => [x.id, `${x.title} (level ${x.level})`] as [string, string])] }, { key: 'level', label: 'If random, level', type: 'select', options: [[0, 'Any'], ...LEVEL_OPTS(1, 8)] }, { key: 'hands', label: 'Play', type: 'select', options: [['both', 'Everything written'], ['rh', 'Melody only']] }, { key: 'pct', label: 'Tempo %', type: 'num', min: 40, max: 120, step: 10 }],
  defaults: { piece: 'random', level: 0, hands: 'both', pct: 100 },
  gen(p, r) {
    const user = get().userPieces;
    const pool = PIECES.filter((x) => !p.level || x.level === p.level);
    const pc_ = p.piece === 'random' ? pick(r, pool.length ? pool : PIECES) : PIECES.find((x) => x.id === p.piece) ?? pieceById(p.piece) ?? PIECES[0];
    const up = user.find((u) => u.id === p.piece);
    const passage = up ? JSON.parse(up.xml) as Passage : pc_.passage;
    const shown = p.hands === 'rh' ? { ...passage, staves: [passage.staves[0]] } : passage;
    const q = readQ(shown, { tempo: Math.round((passage.tempo * (p.pct || 100)) / 100) }, up ? 4 : pc_.level, up ? up.title : `${pc_.title}${pc_.by ? ' · ' + pc_.by : ''}`);
    (q.answer as any).tempoKey = undefined; q.item = 'piece:' + (up ? up.id : pc_.id); return q;
  },
});
def({
  id: 'R5', name: 'Lead sheet', track: 'reading', blurb: 'A melody with chord symbols: play melody or chords.', target: 0,
  params: [{ key: 'part', label: 'Play', type: 'select', options: [['melody', 'Melody'], ['chords', 'Chords, one per bar']] }, { key: 'bars', label: 'Bars', type: 'select', options: [[8, '8'], [16, '16']] }, { key: 'tempo', label: 'Tempo (0 = adaptive)', type: 'num', min: 0, max: 160, step: 4 }],
  defaults: { part: 'melody', bars: 8, tempo: 0 },
  gen(p, r) {
    const passage = genPhrase(8, r, { bars: p.bars, key: p.key }), bl = (passage.time[0] * 4) / passage.time[1];
    const expect: Passage | undefined = p.part === 'chords' ? { ...passage, staves: [{ clef: 'treble', notes: (passage.harm ?? []).map((ms) => ({ p: ms.map((m) => fromMidiSimple(m)), d: bl })) }] } : undefined;
    return readQ(passage, p, 8, p.part === 'chords' ? 'Play the chords, one at the start of each bar' : 'Play the melody', expect);
  },
});
function fromMidiSimple(m: number): Pitch { const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B']; const p = P(names[pc(m)] + '0'); p.o = Math.floor(m / 12) - 1; return p; }
def({
  id: 'R6', name: 'Sight-singing', track: 'reading', blurb: 'A notated phrase and its starting pitch: sing it.', target: 0,
  params: [{ key: 'level', label: 'Level', type: 'select', options: [[1, 'Steps, C to G'], [2, 'Thirds, one octave'], [4, 'Leaps to a fifth']] }, { key: 'key', label: 'Key', type: 'select', options: [['C', 'C major'], ['G', 'G major'], ['F', 'F major'], ['D', 'D major']] }],
  defaults: { level: 1, key: 'C' },
  gen(p, r) {
    const passage = genPhrase(p.level, r, { mode: p.level === 4 ? 'five' : 'rh', hand: 'rh', bars: 4, key: p.level === 1 ? 'C' : p.key, time: [4, 4] });
    const os = onsets(passage), k = key(passage.key);
    return {
      prompt: 'Sing this phrase', sub: 'You will hear the key and your first note. Any octave is fine.', score: { passage }, kbRange: kbFor(os.flatMap((o) => o.midis)),
      play: () => playSeq([{ t: 0, d: 1.5, midis: voicing(diatonic(k, 0)) }, { t: 2, d: 1.5, midis: os[0].midis }], 80, 'piano'),
      answer: { kind: 'steps', steps: os.map((o) => o.midis), octaveFree: true }, item: `sing:${p.level}`, explain: os.map((o) => label(fromMidiSimple(o.midis[0]))).join(' '),
    };
  },
});

// ---------- ear ----------
def({
  id: 'E1', name: 'Pitch comparison', track: 'ear', blurb: 'Two notes: is the second higher, lower or the same?', target: 10000,
  params: [{ key: 'max', label: 'Largest gap (semitones)', type: 'num', min: 1, max: 12, step: 1 }, { key: 'same', label: 'Include "same"', type: 'bool' }], defaults: { max: 12, same: true },
  gen(p, r) {
    const a = rint(r, 55, 76), d = p.same && r() < 0.2 ? 0 : rint(r, 1, p.max) * (r() < 0.5 ? 1 : -1), tb = timbre(p);
    const v = d === 0 ? 'Same' : d > 0 ? 'Higher' : 'Lower';
    return {
      prompt: 'Is the second note higher, lower or the same?', play: () => playSeq([{ t: 0, d: 1, midis: [a] }, { t: 1.2, d: 1, midis: [a + d] }], 80, tb),
      answer: { kind: 'slots', slots: [{ label: 'Second note', choices: p.same ? ['Higher', 'Lower', 'Same'] : ['Higher', 'Lower'], value: v }] }, item: `cmp:${Math.abs(d)}`, explain: `${v}${d ? ` by ${Math.abs(d)} semitone${Math.abs(d) > 1 ? 's' : ''}` : ''}`,
    };
  },
});
def({
  id: 'E2', name: 'Pitch matching', track: 'ear', blurb: 'A note: sing or play it back.', target: 10000,
  params: [{ key: 'white', label: 'White keys only', type: 'bool' }], defaults: { white: true },
  gen(p, r) {
    const vr = get().profile.settings.input === 'mic' ? get().profile.voiceRange : null, lo = vr ? vr[0] : 57, hi = vr ? Math.max(vr[0] + 4, vr[1]) : 72;
    let m = rint(r, lo, hi); while (p.white && isBlack(m)) m = rint(r, lo, hi); const tb = timbre(p);
    return { prompt: 'Sing or play this note back', sub: 'Any octave counts', play: () => playSeq([{ t: 0, d: 2, midis: [m] }], 80, tb), kbRange: [48, 72], answer: { kind: 'steps', steps: [[m]], octaveFree: true }, item: 'match', explain: label(fromMidiSimple(m), true) };
  },
});
def({
  id: 'E3', name: 'Scale degree identification', track: 'ear', blurb: 'A cadence, then a note: name or play its degree.', target: 10000,
  params: [{ key: 'keys', label: 'Keys', type: 'multi', options: [...keyOpts(), ...keyOpts(true)] }, { key: 'degs', label: 'Degrees', type: 'multi', options: DEG.map((d, i) => [i, degLabel(i)] as [number, string]) }, { key: 'chrom', label: 'Chromatic notes', type: 'bool' }, { key: 'n', label: 'Notes per question', type: 'num', min: 1, max: 4, step: 1 }],
  defaults: { keys: ['C'], degs: [0, 2, 4], chrom: false, n: 1 },
  gen(p, r) {
    const k = key(pick(r, p.keys as string[])), sc = (k.minor ? SCALES.minor : SCALES.major).iv.map((x) => x[1]), tonic = midi(k.tonic) > 65 ? midi(k.tonic) - 12 : midi(k.tonic), tb = timbre(p);
    const pool: { semi: number; name: string }[] = (p.degs as number[]).map((d) => ({ semi: sc[d], name: degLabel(d) }));
    if (p.chrom) for (const s of Object.keys(CHROM).map(Number)) if (!sc.includes(s)) pool.push({ semi: s, name: CHROM[s] });
    const picks = Array.from({ length: p.n }, () => pick(r, pool)), ms = picks.map((x) => tonic + x.semi + (r() < 0.25 ? 12 : 0));
    const cad = cadence(k);
    return {
      prompt: p.n > 1 ? 'Which scale degrees do you hear after the cadence?' : 'Which scale degree do you hear after the cadence?', sub: keyLabel(k.name), kbRange: kbFor([tonic, tonic + 12]),
      play: () => playSeq([...cad, ...ms.map((m, i) => ({ t: 5.5 + i * 1.1, d: 1, midis: [m] }))], 100, tb),
      answer: { kind: 'steps', steps: ms.map((m) => [m]), octaveFree: true, alt: picks.map((x, i) => ({ label: p.n > 1 ? `Note ${i + 1}` : 'Degree', choices: pool.map((y) => y.name), value: x.name })) },
      item: 'deg:' + picks[0].name, explain: picks.map((x) => x.name).join(', '),
      after: (ok, given) => {
        const last = ms[ms.length - 1], home = resolution(last, tonic, sc);
        const yours = !ok && given?.length === 1 ? pool.find((y) => y.name === given[0]) : undefined;
        const ev: SeqEv[] = yours ? [{ t: 0, d: 0.9, midis: [tonic + yours.semi + (last - tonic >= 12 ? 12 : 0)] }, ...line(home, 1.4)] : line(home);
        return playSeq(ev, 100, tb);
      },
    };
  },
});
def({
  id: 'E4', name: 'Interval identification by ear', track: 'ear', blurb: 'Two sounded notes: name the interval.', target: 10000,
  params: [{ key: 'ivs', label: 'Intervals', type: 'multi', options: IV_OPTS.filter((x) => x[0] !== 'd5') }, { key: 'mode', label: 'Played', type: 'select', options: [['asc', 'Rising'], ['desc', 'Falling'], ['harm', 'Together'], ['mix', 'Any']] }, { key: 'context', label: 'In a key (a cadence first)', type: 'bool' }, { key: 'fixed', label: 'Always start on C', type: 'bool' }],
  defaults: { ivs: ['M2', 'M3', 'P4', 'P5', 'P8'], mode: 'asc', fixed: false, context: true },
  gen(p, r) {
    const iv = pick(r, p.ivs as string[]), semis = IVS[iv][1], mode = p.mode === 'mix' ? pick(r, ['asc', 'desc', 'harm']) : p.mode, tb = timbre(p);
    const nm = (n: string) => (n === 'A4' ? 'Tritone' : ivLong(n));
    // In a key: both notes are scale degrees, heard after a cadence, so the interval is learned as a pair of degrees.
    const k = key(pick(r, ['C', 'G', 'F', 'D'])), sc = SCALES.major.iv.map((x) => x[1]), tonic = midi(k.tonic) > 65 ? midi(k.tonic) - 12 : midi(k.tonic);
    const lows = sc.map((s, d) => ({ s, d })).filter(({ s }) => sc.includes((s + semis) % 12) && s + semis <= 19);
    const inKey = !!p.context && !p.fixed && lows.length > 0, low = inKey ? pick(r, lows) : null;
    const root = low ? tonic + low.s : p.fixed ? 60 : rint(r, 52, 67);
    const a = mode === 'desc' ? root + semis : root, b = mode === 'desc' ? root : root + semis;
    const degOf = (m: number) => degLabel(sc.indexOf((((m - tonic) % 12) + 12) % 12));
    const notes = (x: number, y: number): SeqEv[] => (mode === 'harm' ? [{ t: 0, d: 2, midis: [x, y] }] : [{ t: 0, d: 1, midis: [x] }, { t: 1.1, d: 1.4, midis: [y] }]);
    const shift = (evs: SeqEv[], by: number) => evs.map((ev) => ({ ...ev, t: ev.t + by }));
    return {
      prompt: 'What interval do you hear?', sub: inKey ? `${keyLabel(k.name)}, after the cadence` : undefined,
      play: () => playSeq(inKey ? [...cadence(k), ...shift(notes(a, b), 5.5)] : notes(a, b), inKey ? 100 : 80, tb),
      answer: { kind: 'slots', slots: [{ label: 'Interval', choices: (p.ivs as string[]).map(nm), value: nm(iv) }] }, item: `eiv:${iv}:${mode}`,
      explain: `${nm(iv)} (${semis} semitone${semis === 1 ? '' : 's'})` + (inKey ? `: degrees ${degOf(a)} to ${degOf(b)}` : ''),
      after: (ok, given) => {
        if (ok) return;
        const g = (p.ivs as string[]).find((x) => nm(x) === given?.[0]); if (!g) return;
        const gs = IVS[g][1], ga = mode === 'desc' ? root + gs : root, gb = mode === 'desc' ? root : root + gs;
        return playSeq([...notes(ga, gb), ...shift(notes(a, b), 3)], 80, tb);   // yours, then the right one
      },
    };
  },
});
def({
  id: 'E5', name: 'Chord quality', track: 'ear', blurb: 'A sounded chord: name the quality.', target: 10000,
  params: [{ key: 'quals', label: 'Chord types', type: 'multi', options: QUAL_OPTS }, { key: 'invs', label: 'Inversions', type: 'multi', options: [[0, 'Root position'], [1, '1st inversion'], [2, '2nd inversion']] }, { key: 'broken', label: 'Play as broken chord', type: 'bool' }, { key: 'askInv', label: 'Ask for the inversion too', type: 'bool' }],
  defaults: { quals: ['maj', 'min'], invs: [0], broken: false, askInv: false },
  gen(p, r) {
    const q = pick(r, p.quals as string[]), inv = Math.min(pick(r, p.invs as number[]), QUAL[q].iv.length - 1), tb = timbre(p);
    // In a key: the chord is one the key really has (a major chord as I, IV or V; minor as ii, iii or vi; diminished as vii°; dominant 7th as V7), heard after a cadence.
    const HOME: Record<string, number[]> = { maj: [0, 3, 4], min: [1, 2, 5], dim: [6], dom7: [4] };
    const k = key(pick(r, ['C', 'G', 'F'])), sc = SCALES.major.iv.map((x) => x[1]), tonic = midi(k.tonic) > 65 ? midi(k.tonic) - 12 : midi(k.tonic);
    const inKey = p.context !== false && !!HOME[q], deg = inKey ? pick(r, HOME[q]) : -1;
    const root = inKey ? tonic + sc[deg] - (sc[deg] > 7 ? 12 : 0) : rint(r, 52, 64);
    const build = (qq: string) => { const out = QUAL[qq].iv.map((x) => root + x[1]); for (let i = 0; i < Math.min(inv, out.length - 1); i++) out.push(out.shift()! + 12); return out; };
    const ms = build(q);
    const slots: Slot[] = [{ label: 'Quality', choices: (p.quals as string[]).map((x) => QUAL[x].name), value: QUAL[q].name }];
    if (p.askInv) slots.push({ label: 'Inversion', choices: (p.invs as number[]).map((i) => INV[i]), value: INV[inv] });
    const sound = (xs: number[], t0 = 0): SeqEv[] => p.broken ? [...xs.map((m, i) => ({ t: t0 + i * 0.5, d: 0.5, midis: [m] })), { t: t0 + xs.length * 0.5 + 0.2, d: 2, midis: xs }] : [{ t: t0, d: 2.4, midis: xs }];
    return {
      prompt: 'What kind of chord is this?', sub: inKey ? `${keyLabel(k.name)}, after the cadence` : undefined,
      play: () => playSeq(inKey ? [...cadence(k), ...sound(ms, 5.5)] : sound(ms), inKey ? 100 : 80, tb),
      answer: { kind: 'slots', slots }, item: `eq:${q}:${inv}`, explain: QUAL[q].name + invText(inv) + (inKey ? ` (the ${['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'][deg]}${q === 'dom7' ? '7' : ''} chord of ${keyLabel(k.name)})` : ''),
      after: (ok, given) => {
        if (ok) return;
        const g = (p.quals as string[]).find((x) => QUAL[x].name === given?.[0]); if (!g) return;
        return playSeq([...sound(build(g)), ...sound(ms, p.broken ? 4.5 : 3)], 80, tb);   // yours, then the right one
      },
    };
  },
});
def({
  id: 'E6', name: 'Rhythm dictation', track: 'ear', blurb: 'A played rhythm: tap it back.', target: 0,
  params: [{ key: 'level', label: 'Rhythm vocabulary', type: 'select', options: LEVEL_OPTS(1, 6) }, { key: 'bars', label: 'Bars', type: 'select', options: [[1, '1'], [2, '2'], [4, '4']] }, { key: 'tempo', label: 'Tempo', type: 'num', min: 50, max: 140, step: 4 }, { key: 'mode', label: 'Answer by', type: 'select', options: [['auto', 'Tapping (or picking, if your input is Choices)'], ['tap', 'Tapping it back'], ['pick', 'Picking the written rhythm']] }],
  defaults: { level: 1, bars: 1, tempo: 80, mode: 'auto' },
  gen(p, r) {
    const mkP = (): Passage => ({ key: 'C', time: [4, 4], tempo: p.tempo, staves: [{ clef: 'percussion', notes: genRhythm(p.level, r, p.bars, [4, 4]) }] });
    const passage = mkP();
    if (p.mode === 'pick' || (p.mode !== 'tap' && get().profile.settings.input === 'choice')) {
      const sig = (x: Passage) => x.staves[0].notes.map((n) => (n.rest ? -n.d : n.d)).join(',');
      const opts = [passage]; for (let i = 0; i < 40 && opts.length < 3; i++) { const c = mkP(); if (!opts.some((o) => sig(o) === sig(c))) opts.push(c); }
      const order = shuffle(r, opts), names = ['A', 'B', 'C'].slice(0, order.length), spb = 60 / p.tempo, os = onsets(passage), len = p.bars * 4;
      return {
        prompt: 'Which rhythm did you hear?', sub: 'One bar of clicks, then the rhythm',
        play: () => { const t0 = now() + 0.15; for (let i = 0; i < 4 + len; i++) click(t0 + i * spb, i % 4 === 0); os.forEach((o) => playNote(79, t0 + (4 + o.t) * spb, 0.2, 'piano', 0.85, true)); return (4 + len) * spb + 0.3; },
        answer: { kind: 'slots', slots: [{ label: 'Rhythm', choices: names, value: names[order.indexOf(passage)], scores: order.map((o) => ({ passage: o, showTime: true })) }] }, item: `erh:${p.level}`, explain: 'The matching rhythm is marked',
      };
    }
    return { prompt: 'Listen, then tap the rhythm back', sub: 'You will hear it once with the beat, then it is your turn', answer: { kind: 'rhythm', passage, tempo: p.tempo, visual: false }, item: `erh:${p.level}`, explain: 'Rhythm echo' };
  },
});
function melody(r: Rng, k: Key, len: number, leap: number): number[] {
  const out: number[] = []; let d = pick(r, [0, 2, 4, 7]);
  for (let i = 0; i < len; i++) {
    if (i) { let step = rint(r, 1, r() < 0.7 ? 1 : leap) * (r() < 0.5 ? 1 : -1); if (d + step < -1 || d + step > 8) step = -step; d += step; }
    if (i === len - 1 && len > 3) d = Math.abs(d - 7) < Math.abs(d) ? 7 : 0;
    out.push(d);
  }
  return out;
}
def({
  id: 'E7', name: 'Melodic dictation', track: 'ear', blurb: 'A played melody: play it back or name its degrees.', target: 20000,
  params: [{ key: 'keys', label: 'Keys', type: 'multi', options: [...keyOpts(), ...keyOpts(true)] }, { key: 'len', label: 'Notes', type: 'num', min: 2, max: 8, step: 1 }, { key: 'leap', label: 'Largest leap (scale steps)', type: 'num', min: 1, max: 5, step: 1 }],
  defaults: { keys: ['C'], len: 3, leap: 2 },
  gen(p, r) {
    const k = key(pick(r, p.keys as string[])), sc = keyScale_(k), ds = melody(r, k, p.len, p.leap), tb = timbre(p);
    const tonicShift = midi(k.tonic) > 65 ? -12 : 0;
    const ms = ds.map((d) => midi(sc[((d % 7) + 7) % 7]) + 12 * Math.floor(d / 7) + tonicShift), names = ds.map((d) => degLabel(((d % 7) + 7) % 7));
    return {
      prompt: 'Play this melody back', sub: `${keyLabel(k.name)} · ${p.len} notes`, kbRange: kbFor(ms), play: () => playSeq([...cadence(k), ...ms.map((m, i) => ({ t: 5.5 + i * 0.9, d: 0.85, midis: [m] }))], 100, tb),
      answer: { kind: 'steps', steps: ms.map((m) => [m]), octaveFree: true, alt: names.map((n, i) => ({ label: `Note ${i + 1}`, choices: DEG.map((_, j) => degLabel(j)), value: n })) },
      item: `mel:${p.len}`, explain: names.join(', '), reveal: free(ms.map((m) => ({ p: [spellIn(m, k)], d: 1 })), 'treble', k.name),
      after: () => { const t = midi(k.tonic) + tonicShift, sc2 = (k.minor ? SCALES.minor : SCALES.major).iv.map((x) => x[1]); return playSeq([...line(ms, 0, 0.55).map((ev) => ({ ...ev, d: 0.5 })), ...line(resolution(ms[ms.length - 1], t, sc2).slice(1), ms.length * 0.55 + 0.2)], 100, tb); },
    };
  },
});
const keyScale_ = (k: Key) => scale(k.tonic, k.minor ? 'minor' : 'major');
function spellIn(m: number, k: Key): Pitch { const hit = keyScale_(k).find((x) => pc(midi(x)) === pc(m)) ?? fromMidiSimple(m); const o = { ...hit, o: 0 }; o.o = Math.round((m - midi(o)) / 12); return o; }
const chordVoice = (c: { root: Pitch; q: string }) => voicing(c);
def({
  id: 'E8', name: 'Chord function', track: 'ear', blurb: 'A cadence, then one chord: give its Roman numeral.', target: 10000,
  params: [{ key: 'keys', label: 'Keys', type: 'multi', options: [...keyOpts(), ...keyOpts(true)] }, { key: 'pool', label: 'Chords', type: 'multi', options: ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°', 'V7', 'i', 'iv', 'VI', 'III', 'V7/V', 'V7/vi', '♭VII', '♭VI'].map((x) => [x, x]) }],
  defaults: { keys: ['C'], pool: ['I', 'IV', 'V'] },
  gen(p, r) {
    const k = key(pick(r, p.keys as string[])), map = rnMap(k), pool = (p.pool as string[]).filter((x) => map[x]), rn = pick(r, pool.length ? pool : Object.keys(map).slice(0, 3)), c = map[rn], tb = timbre(p);
    return {
      prompt: 'Which chord do you hear after the cadence?', sub: keyLabel(k.name), kbRange: [48, 72], play: () => playSeq([...cadence(k), { t: 5.5, d: 2.4, midis: chordVoice(c) }], 100, tb),
      answer: { kind: 'steps', steps: [chordTones({ ...c.root, o: 4 }, c.q).map(midi)], octaveFree: true, alt: [{ label: 'Numeral', choices: pool, value: rn }] }, item: `fn:${rn}`, explain: `${rn}: ${chordSym(c.root, c.q)}`,
      after: (ok, given) => {
        const g = !ok && given?.[0] ? map[given[0]] : undefined, tonicChord = chordVoice(map[k.minor ? 'i' : 'I']);
        // yours (if you picked one), the right chord, then home to the tonic chord
        return playSeq([...(g ? [{ t: 0, d: 1.4, midis: chordVoice(g) }] : []), { t: g ? 1.8 : 0, d: 1.4, midis: chordVoice(c) }, { t: g ? 3.4 : 1.6, d: 1.8, midis: tonicChord }], 90, tb);
      },
    };
  },
});
export function bandEvents(chords: number[][], beatsPer: number, style: string): SeqEv[] {
  const evs: SeqEv[] = [];
  chords.forEach((ms, i) => {
    const t = i * beatsPer;
    if (style === 'band') { evs.push({ t, d: beatsPer * 0.5, midis: [ms[0] - 12] }, { t: t + beatsPer / 2, d: beatsPer * 0.5, midis: [ms[0] - 12] }); for (let b = 0; b < beatsPer; b++) evs.push({ t: t + b, d: 0.9, midis: ms.slice(1) }); }
    else evs.push({ t, d: beatsPer * 0.95, midis: ms });
  });
  return evs;
}
def({
  id: 'E9', name: 'Progression dictation', track: 'ear', blurb: 'A played progression: give each chord in order.', target: 30000,
  params: [{ key: 'keys', label: 'Keys', type: 'multi', options: [...keyOpts(), ...keyOpts(true)] }, { key: 'pool', label: 'Chords', type: 'multi', options: ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'V7', 'i', 'iv', 'VI', 'III', 'V7/V', 'V7/vi', '♭VII', '♭VI', 'iv'].filter((x, i, a) => a.indexOf(x) === i).map((x) => [x, x]) }, { key: 'len', label: 'Chords', type: 'num', min: 2, max: 8, step: 1 }, { key: 'style', label: 'Arrangement', type: 'select', options: [['piano', 'Block chords'], ['band', 'Band']] }, { key: 'tempo', label: 'Tempo', type: 'num', min: 60, max: 140, step: 4 }],
  defaults: { keys: ['C'], pool: ['I', 'IV', 'V'], len: 4, style: 'piano', tempo: 96 },
  gen(p, r) {
    const k = key(pick(r, p.keys as string[])), map = rnMap(k), pool = (p.pool as string[]).filter((x) => map[x]);
    const fixed = p.prog as string[] | undefined; const tonicRn = k.minor ? 'i' : 'I';
    const seq: string[] = fixed ?? [];
    if (!fixed) for (let i = 0; i < p.len; i++) { let c = i === 0 && pool.includes(tonicRn) && r() < 0.7 ? tonicRn : pick(r, pool); for (let t = 0; t < 5 && c === seq[i - 1]; t++) c = pick(r, pool); seq.push(c); }
    const cs = seq.map((rn) => map[rn]), tb = timbre(p), evs = bandEvents(cs.map(chordVoice), 2, p.style);
    return {
      prompt: 'Which chords do you hear, in order?', sub: `${keyLabel(k.name)} · ${seq.length} chords`, kbRange: [48, 72], play: () => playSeq(evs, p.tempo, tb as Timbre),
      answer: { kind: 'steps', steps: cs.map((c) => chordTones({ ...c.root, o: 4 }, c.q).map(midi)), octaveFree: true, alt: seq.map((rn, i) => ({ label: `Chord ${i + 1}`, choices: pool, value: rn })) },
      item: `prog:${seq.length}`, explain: seq.join(' – ') + '  (' + cs.map((c) => chordSym(c.root, c.q)).join(' – ') + ')',
    };
  },
});
def({
  id: 'T13', name: 'Score markings', track: 'theory', blurb: 'A marking from real sheet music: what does it tell you to do?', target: 6000,
  params: [{ key: 'sets', label: 'Markings', type: 'multi', options: (Object.entries(MARK_SETS) as [string, string][]) }, { key: 'reverse', label: 'Show the meaning, pick the marking', type: 'bool' }],
  defaults: { sets: ['dyn'], reverse: false },
  gen(p, r) {
    const pool = MARKINGS.filter((m) => (p.sets as string[]).includes(m.set)), m = pick(r, pool);
    const others = shuffle(r, pool.filter((x) => x.id !== m.id)).slice(0, 3), choices = shuffle(r, [m, ...others]);
    const score = !p.reverse && m.staff ? free(parseNotes(m.staff)) : undefined;
    return p.reverse
      ? { prompt: `Which marking means "${m.meaning}"?`, answer: { kind: 'slots', slots: [{ label: 'Marking', choices: choices.map((x) => x.name), value: m.name }] }, item: 'mk:' + m.id, explain: `${m.name}: ${m.meaning}` }
      : { prompt: score ? 'What does the marking on this music mean?' : `What does “${m.sym}” mean?`, score, answer: { kind: 'slots', slots: [{ label: 'Meaning', choices: choices.map((x) => x.meaning), value: m.meaning }] }, item: 'mk:' + m.id, explain: `${m.name}: ${m.meaning}` };
  },
});
// ---------- the Rhythm track ----------
/** One-beat rhythm cells, read as whole words (as Takadimi and count-by-beat methods teach). Durations in beats; negative = rest. */
export const CELLS: { id: string; d: number[]; count: string }[] = [
  { id: 'q', d: [1], count: '1' }, { id: 'ee', d: [0.5, 0.5], count: '1 &' }, { id: 'ssss', d: [0.25, 0.25, 0.25, 0.25], count: '1 e & a' },
  { id: 'ess', d: [0.5, 0.25, 0.25], count: '1 & a' }, { id: 'sse', d: [0.25, 0.25, 0.5], count: '1 e &' }, { id: 'ses', d: [0.25, 0.5, 0.25], count: '1 e (&) a' },
  { id: 'des', d: [0.75, 0.25], count: '1 (e &) a' }, { id: 're', d: [-0.5, 0.5], count: '(1) &' }, { id: 'trip', d: [1 / 3, 1 / 3, 1 / 3], count: '1-trip-let' }, { id: 'qr', d: [-1], count: '(1)' },
];
const cellNotes = (c: { d: number[] }): PNote[] => c.d.map((d) => (d < 0 ? { p: [], d: -d, rest: true } : { p: [P('B4')], d, tup: Math.abs(d - 1 / 3) < 1e-6 || undefined }));
const percP = (notes: PNote[], time: [number, number] = [1, 4]): ScoreSpec => ({ passage: { key: 'C', time, tempo: 80, free: true, staves: [{ clef: 'percussion', notes }] }, showTime: false });
def({
  id: 'R7', name: 'Keep the beat', track: 'rhythm', blurb: 'Music plays: tap the beat. No notation, just the pulse.', target: 0,
  params: [{ key: 'feel', label: 'Music', type: 'select', options: [['chords', 'Chords on every beat, with a click'], ['melody', 'A melody, no click after the count-in'], ['offbeat', 'Off-beat chords, no click']] }, { key: 'bars', label: 'Bars', type: 'select', options: [[4, '4'], [8, '8']] }, { key: 'time', label: 'Time', type: 'select', options: [['4/4', '4/4'], ['3/4', '3/4']] }, { key: 'tempo', label: 'Tempo', type: 'num', min: 50, max: 140, step: 4 }],
  defaults: { feel: 'chords', bars: 4, time: '4/4', tempo: 84 },
  gen(p, r) {
    const time = String(p.time).split('/').map(Number) as [number, number], bl = time[0], k = key(pick(r, ['C', 'G', 'F']));
    const prog = [0, 3, 4, 0, 5, 3, 4, 0].slice(0, p.bars).map((d) => voicing(diatonic(k, d)));
    const backing: SeqEv[] = [];
    if (p.feel === 'melody') { const mel = genPhrase(4, r, { key: k.name, time, bars: p.bars, hand: 'rh', mode: 'five' }); onsets(mel).forEach((o) => backing.push({ t: o.t, d: o.d * 0.95, midis: o.midis })); prog.forEach((c, b) => backing.push({ t: b * bl, d: bl * 0.95, midis: [c[0] - 12] })); }
    else prog.forEach((c, b) => { for (let i = 0; i < bl; i++) backing.push({ t: b * bl + i + (p.feel === 'offbeat' ? 0.5 : 0), d: p.feel === 'offbeat' ? 0.4 : 0.9, midis: i === 0 && p.feel !== 'offbeat' ? c : c.slice(1) }); if (p.feel === 'offbeat') backing.push({ t: b * bl, d: bl * 0.9, midis: [c[0] - 12] }); });
    const passage: Passage = { key: 'C', time, tempo: p.tempo, staves: [{ clef: 'percussion', notes: Array.from({ length: p.bars * bl }, () => ({ p: [P('B4')], d: 1 })) }] };
    return { prompt: 'Tap the beat', sub: p.feel === 'chords' ? 'Tap along with each beat of the music' : 'After the count-in there is no click: find the beat in the music and keep it', answer: { kind: 'rhythm', passage, tempo: p.tempo, visual: false, listen: false, backing, clicks: p.feel === 'chords' ? 'all' : 'none' }, item: `beat:${p.feel}`, explain: 'Keeping the beat' };
  },
});
def({
  id: 'R8', name: 'Beat cells', track: 'rhythm', blurb: 'A one-beat rhythm: name how it is counted, or pick it by ear.', target: 5000,
  params: [{ key: 'cells', label: 'Cells', type: 'multi', options: CELLS.map((c) => [c.id, c.count] as [string, string]) }, { key: 'way', label: 'Question', type: 'select', options: [['see', 'See it, name the counting'], ['hear', 'Hear it, pick the notation']] }],
  defaults: { cells: ['q', 'ee', 'ssss', 'ess', 'sse'], way: 'see' },
  gen(p, r) {
    const pool = CELLS.filter((c) => (p.cells as string[]).includes(c.id)), c = pick(r, pool), opts = shuffle(r, [c, ...shuffle(r, pool.filter((x) => x.id !== c.id)).slice(0, 3)]);
    if (p.way === 'hear') {
      const os = c.d.reduce((acc: number[], d, i) => { const t = c.d.slice(0, i).reduce((a, x) => a + Math.abs(x), 0); if (d > 0) acc.push(t); return acc; }, []);
      return { prompt: 'Which one-beat rhythm do you hear?', sub: 'Two clicks set the beat, then the rhythm sounds on the next beat',
        play: () => { const spb = 60 / 72, t0 = now() + 0.15; for (let i = 0; i < 4; i++) click(t0 + i * spb, i === 0); os.forEach((t) => playNote(79, t0 + (2 + t) * spb, 0.15, 'piano', 0.85, true)); return 4 * spb + 0.3; },
        answer: { kind: 'slots', slots: [{ label: 'Rhythm', choices: opts.map((x) => x.count), value: c.count, scores: opts.map((x) => percP(cellNotes(x))) }] }, item: 'cellh:' + c.id, explain: `Counted ${c.count}` };
    }
    return { prompt: 'How do you count this beat?', score: percP(cellNotes(c)), answer: { kind: 'slots', slots: [{ label: 'Counting', choices: opts.map((x) => x.count), value: c.count }] }, item: 'cell:' + c.id, explain: `${c.count}${c.d.some((d) => d < 0) ? ' (the bracketed count is silent)' : ''}` };
  },
});
def({
  id: 'R9', name: 'Two-hand rhythm', track: 'rhythm', blurb: 'Two rhythm lines at once: left hand taps the lower, right hand the upper.', target: 0,
  params: [{ key: 'level', label: 'Rhythm vocabulary', type: 'select', options: [[1, 'Quarters and halves'], [2, 'With rests'], [3, 'With eighths'], [9, '3 against 2']] }, { key: 'bars', label: 'Bars', type: 'select', options: [[2, '2'], [4, '4']] }, { key: 'tempo', label: 'Tempo (0 = adaptive)', type: 'num', min: 0, max: 140, step: 4 }],
  defaults: { level: 1, bars: 2, tempo: 0 },
  gen(p, r) {
    const time: [number, number] = [4, 4];
    let rh: PNote[], lh: PNote[];
    if (p.level === 9) { rh = Array.from({ length: p.bars * 4 }, () => cellNotes(CELLS[8])).flat(); lh = Array.from({ length: p.bars * 8 }, () => ({ p: [P('B4')], d: 0.5 })); }
    else { rh = genRhythm(p.level, r, p.bars, time); lh = genRhythm(Math.max(1, p.level - 1), r, p.bars, time); for (let i = 0; i < 8 && JSON.stringify(lh) === JSON.stringify(rh); i++) lh = genRhythm(1, r, p.bars, time); }
    const as = (ns: PNote[], pitch: string) => ns.map((n) => (n.rest ? n : { ...n, p: [P(pitch)] }));
    const passage: Passage = { key: 'C', time, tempo: p.tempo || 60, staves: [{ clef: 'percussion', notes: as(rh, 'C5') }, { clef: 'percussion', notes: as(lh, 'C3') }] };
    return { prompt: p.level === 9 ? 'Three against two: right hand triplets, left hand eighths' : 'Tap both lines: left hand the lower line, right hand the upper', sub: 'Use the two pads, two MIDI keys (low and high), or keys A and J', answer: { kind: 'perform', passage, tempo: p.tempo || 0, tempoKey: 'rh2:' + p.level, pads: true }, item: `rh2:${p.level}`, explain: 'Two-hand rhythm' };
  },
});
def({
  id: 'E10', name: 'Rushing or dragging?', track: 'rhythm', blurb: 'A short passage: does it hold its tempo, speed up or slow down?', target: 8000,
  params: [{ key: 'amount', label: 'Change', type: 'select', options: [[0.16, 'Obvious (16%)'], [0.09, 'Clear (9%)'], [0.05, 'Subtle (5%)']] }],
  defaults: { amount: 0.16 },
  gen(p, r) {
    const kind = pick(r, ['steady', 'rush', 'drag']), mel = genPhrase(2, r, { key: 'C', hand: 'rh', bars: 4, time: [4, 4] }), os = onsets(mel);
    const answer = { steady: 'Steady', rush: 'Rushing (speeding up)', drag: 'Dragging (slowing down)' } as Record<string, string>;
    // the tempo drifts smoothly through the passage; the first bar is always on tempo so there is a reference
    const at = (beat: number) => { const f = Math.max(0, (beat - 4) / 12); return kind === 'steady' ? 1 : kind === 'rush' ? 1 - p.amount * f : 1 + p.amount * f; };
    const time = (beat: number) => { let s = 0; for (let b = 0; b < beat; b += 0.25) s += 0.25 * at(b); return s; };
    return { prompt: 'Does this keep a steady tempo?', sub: 'Listen to the beat after the first bar',
      play: () => { const spb = 60 / 96, t0 = now() + 0.15; os.forEach((o) => o.midis.forEach((m) => playNote(m, t0 + time(o.t) * spb, Math.max(0.15, o.d * 0.9 * spb), 'piano', 0.7, true))); for (let b = 0; b < 16; b++) playNote(48, t0 + time(b) * spb, 0.25 * spb, 'piano', 0.35, true); return time(16) * spb + 0.4; },
      answer: { kind: 'slots', slots: [{ label: 'Tempo', choices: ['Steady', 'Rushing (speeding up)', 'Dragging (slowing down)'], value: answer[kind] }] }, item: 'drift:' + kind, explain: answer[kind] };
  },
});
// ---------- accompanying a lead sheet, and tunes by ear ----------
interface AccLevel { name: string; keys: string[]; styles: LhStyle[]; written: boolean; gen: number; bars: number }
const ACC_LEVELS: Record<number, AccLevel> = {
  1: { name: 'Root notes, written out', keys: ['C', 'G', 'F'], styles: ['root'], written: true, gen: 2, bars: 4 },
  2: { name: 'Root and fifth, or block chords, written out', keys: ['C', 'G', 'F'], styles: ['fifth', 'close'], written: true, gen: 4, bars: 8 },
  3: { name: 'Broken chords and waltz, minor keys too, written out', keys: ['C', 'G', 'F', 'D', 'Am', 'Em', 'Dm'], styles: ['brokenFifth', 'waltz', 'close'], written: true, gen: 4, bars: 8 },
  4: { name: 'Chord symbols only: held and block', keys: ['C', 'G', 'F', 'D', 'Am', 'Em', 'Dm'], styles: ['root', 'fifth', 'close'], written: false, gen: 5, bars: 8 },
  5: { name: 'Chord symbols only: any pattern', keys: ['C', 'G', 'F', 'D', 'Bb', 'A', 'Am', 'Em', 'Dm', 'Gm'], styles: ['brokenFifth', 'waltz', 'alberti', 'close'], written: false, gen: 6, bars: 8 },
};
const lc = (x: string) => x.toLowerCase().replace('alberti', 'Alberti');
const LEAD_PLANS = LEAD_TUNES.map((tn) => { const notes = tuneNotes(tn); return { tn, notes, plan: chordPlan(key(tn.key), notes, tn.time) }; });
def({
  id: 'R10', name: 'Accompany', track: 'reading', blurb: 'A melody with chord symbols: play it with a left-hand pattern.', target: 0,
  params: [{ key: 'level', label: 'Level', type: 'select', options: Object.entries(ACC_LEVELS).map(([n, v]) => [+n, `${n}. ${v.name}`] as [number, string]) },
    { key: 'style', label: 'Left hand', type: 'select', options: [['auto', 'By level'], ...ACC_STYLES.map((x) => [x, STYLE_NAME[x]] as [string, string])] },
    { key: 'source', label: 'Music', type: 'select', options: [['any', 'Tunes and new melodies'], ['tune', 'Real tunes'], ['new', 'New melodies']] },
    { key: 'written', label: 'Left hand', type: 'select', options: [['auto', 'Written out at levels 1 to 3'], ['yes', 'Always written out'], ['no', 'Chord symbols only']] },
    { key: 'tempo', label: 'Tempo (0 = adaptive)', type: 'num', min: 0, max: 160, step: 4 }],
  defaults: { level: 1, style: 'auto', source: 'any', written: 'auto', tempo: 0 },
  gen(p, r) {
    const lv = ACC_LEVELS[p.level] ? +p.level : 1, L = ACC_LEVELS[lv], want = p.style && p.style !== 'auto' ? (p.style as LhStyle) : null;
    const fits = (time: [number, number]) => (want ? styleFits(want, time) : L.styles.some((x) => styleFits(x, time)));
    // a tune is played in one of the level's keys of its own mode: minor tunes only where the level has minor keys
    const keysFor = (minor: boolean) => L.keys.filter((x) => /m$/.test(x) === minor);
    const tunes = LEAD_PLANS.filter((x) => x.plan && planLevel(x.plan) <= Math.min(3, lv) && fits(x.tn.time) && keysFor(isMinor(x.tn)).length);
    const useTune = tunes.length > 0 && (p.source === 'tune' || (p.source !== 'new' && r() < 0.6));
    let k: Key, melody: PNote[], plan: number[][], time: [number, number], title: string | undefined;
    if (useTune) {
      const x = pick(r, tunes), kn = pick(r, keysFor(isMinor(x.tn))); k = key(kn); time = x.tn.time; plan = x.plan!; title = x.tn.title; melody = transpose(x.notes, x.tn.key, kn);
    } else {
      const times = ([[4, 4], [3, 4]] as [number, number][]).filter(fits); time = pick(r, times.length ? times : [[4, 4]]);
      const kn = pick(r, L.keys), ph = genPhrase(L.gen, r, { mode: 'lead', key: kn, time, bars: L.bars, pickup: false }); k = key(kn);
      melody = ph.staves[0].notes; plan = planFromHarm(k, ph.harm ?? []);
    }
    const ok = (x: LhStyle) => styleFits(x, time), styles = want && ok(want) ? [want] : L.styles.filter(ok);
    const style: LhStyle = pick(r, styles.length ? styles : ['root']);
    const full = accompany(k, melody, plan, time, lv <= 2 ? 60 : 66, style, title);
    const written = p.written === 'yes' || (p.written !== 'no' && L.written);
    const shown: Passage = written ? full : { ...full, staves: [full.staves[0]] };
    return {
      prompt: written ? 'Play the melody and the left hand' : 'Play the melody, with the left hand from the chords',
      sub: `${title ? title + ' · ' : ''}Left hand: ${lc(STYLE_NAME[style])}, ${STYLE_HOW[style]}${written ? '' : ' (any octave)'}`,
      kbRange: kbFor(onsets(full).flatMap((o) => o.midis)),
      answer: { kind: 'perform', passage: shown, expect: written ? undefined : full, tempo: p.tempo || 0, tempoKey: 'acc' + lv, lhFree: !written || undefined },
      item: `acc:${lv}:${style}`, explain: `Melody with ${lc(STYLE_NAME[style])}`,
    };
  },
});
interface EarLevel { name: string; max: number; span: number; start: boolean; move: boolean }
const EAR_LEVELS: Record<number, EarLevel> = {
  1: { name: 'Short phrases, first note given', max: 6, span: 7, start: true, move: false },
  2: { name: 'Longer phrases, first note given', max: 8, span: 9, start: true, move: false },
  3: { name: 'Whole phrases, key given', max: 16, span: 24, start: false, move: false },
  4: { name: 'Whole phrases in any key', max: 16, span: 24, start: false, move: true },
};
const EAR_PHRASES = earPhrases(TUNES);
const EAR_KEYS = { major: ['C', 'G', 'F', 'D', 'Bb', 'A', 'Eb'], minor: ['Am', 'Em', 'Dm', 'Gm', 'Bm', 'Cm'] };
/** Where "phrase by phrase" has got to: the tune and the phrase answered last. Kept in the profile, so it survives a reload. */
export const earPosition = (): { tune: string; i: number } | null => get().profile.earAt ?? null;
def({
  id: 'E11', name: 'Tunes by ear', track: 'ear', blurb: 'A phrase of a well-known tune: play it back.', target: 20000,
  params: [{ key: 'level', label: 'Level', type: 'select', options: Object.entries(EAR_LEVELS).map(([n, v]) => [+n, `${n}. ${v.name}`] as [number, string]) },
    { key: 'part', label: 'Phrase', type: 'select', options: [['start', 'The opening'], ['any', 'Any phrase'], ['next', 'Phrase by phrase through a tune']] },
    { key: 'rhythm', label: 'Rhythm', type: 'select', options: [['auto', 'Shown from level 3, on keys and MIDI'], ['on', 'Check rhythm too'], ['off', 'Notes only']] }],
  defaults: { level: 1, part: 'start', rhythm: 'auto' },
  gen(p, r) {
    const lv = EAR_LEVELS[p.level] ? +p.level : 1, L = EAR_LEVELS[lv], tb = timbre(p);
    const fit = EAR_PHRASES.filter((x) => x.ms.length <= L.max && x.span <= L.span), at = p.part === 'next' ? earPosition() : null;
    let ph: EarPhrase | undefined;
    if (at) ph = fit.find((x) => x.tune.id === at.tune && x.i > at.i);
    if (!ph) { const pool = p.part === 'any' ? fit : fit.filter((x) => x.i === 0); ph = pick(r, pool.length ? pool : EAR_PHRASES.filter((x) => x.i === 0)); }
    const tn = ph.tune, minor = isMinor(tn), kn = L.move ? pick(r, EAR_KEYS[minor ? 'minor' : 'major'].filter((x) => x !== tn.key)) : tn.key, k = key(kn);
    const notes = transpose(ph.notes, tn.key, kn, 57, 79), sounding = notes.filter((n) => !n.rest), ms = sounding.map((n) => midi(n.p[0]));
    const passage: Passage = { key: kn, time: tn.time, tempo: tn.tempo, staves: [{ clef: 'treble', notes: phraseInBars(notes, ph.at) }] }, os = onsets(passage);
    const tempo = Math.round(tn.tempo * (lv <= 2 ? 0.85 : 1)), lead = L.start ? 0 : 2.5;
    const tune = (t0: number): SeqEv[] => os.map((o) => ({ t: t0 + o.t - os[0].t, d: o.d * 0.95, midis: o.midis }));
    const n = tn.phrases.length, which = p.part === 'next' && n > 1 ? ` · phrase ${ph.i + 1} of ${n}` : '';
    // Rhythm: by default shown (not graded) from level 3 when played on keys or MIDI; "on" makes it count, any input.
    const rhythm = p.rhythm === 'on' ? 'need' as const : p.rhythm !== 'off' && lv >= 3 ? 'show' as const : undefined;
    const done = { tune: tn.id, i: ph.i };
    return {
      prompt: 'Play this phrase back', sub: `${tn.title}${which} · ${ms.length} notes · ${L.start ? 'starts on ' + label(sounding[0].p[0]) : keyLabel(kn)}${rhythm === 'need' ? ' · in time' : ''}`, kbRange: kbFor(ms),
      play: () => playSeq([...(L.start ? [] : [{ t: 0, d: 1.6, midis: voicing(diatonic(k, 0)) }]), ...tune(lead)], tempo, tb),
      answer: { kind: 'steps', steps: ms.map((m) => [m]), octaveFree: true, rhythm: rhythm && { beats: os.map((o) => o.t - os[0].t), beatMs: 60000 / tempo, mode: rhythm } }, item: `tune:${tn.id}:${ph.i}`,
      explain: `${tn.title}: ${sounding.map((x) => label(x.p[0])).join(' ')}`, reveal: { passage: { ...passage, free: false }, showTime: true },
      after: (ok) => (ok ? undefined : playSeq(tune(0), tempo, tb)),
      // phrase by phrase moves on once a phrase has been answered, and remembers where it is across reloads
      answered: p.part === 'next' ? () => setState((s) => { s.profile.earAt = done; }) : undefined,
    };
  },
});
export const EX_LIST = Object.values(EX);
/** How an exercise is answered: 'choices' only, 'play' only, or 'either' (play it or pick from choices). */
export const answerStyle = (id: string): 'choices' | 'play' | 'either' =>
  ['T2', 'T3', 'T4', 'T5', 'T6', 'T9', 'T11', 'T13', 'R8', 'E1', 'E4', 'E5', 'E10'].includes(id) ? 'choices' : ['T1', 'E3', 'E7', 'E8', 'E9'].includes(id) ? 'either' : 'play';
export const exParams = (id: string, preset: Record<string, any> = {}) => ({ ...EX[id].defaults, ...preset });
export { LEVELS, shuffle };
