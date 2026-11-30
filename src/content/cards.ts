// The tables the cheat sheets and the flash cards share, and the flash-card decks and schedule.
// Kept apart from the Reference screen so the Home and Practice screens can count due cards without loading it.
import { P, Pitch, midi, pname, pretty, key as mkKey, keyLabel, scale, QUAL, IVS, ivLong, addInterval, chordTones, allKeys } from '../music';
import { mk, Passage, parseNotes } from '../passage';
import { MARKINGS } from './markings';
import { CELLS } from '../exercises';
import { playSeq, stopAll } from '../audio';
import { get } from '../store';

export const freeP = (text: string, o: Partial<Passage> & { clef?: 'treble' | 'bass' } = {}): Passage => ({ ...mk(text, o), free: true });
export const names = (ps: Pitch[]) => ps.map((p) => pretty(pname(p))).join('  ');
export const hear = (ms: number[], together = false) => { stopAll(); try { playSeq(together ? [{ t: 0, d: 2, midis: ms }] : ms.map((m, i) => ({ t: i * 0.5, d: 0.5, midis: [m] })), 60, get().profile.settings.timbre, 0.05, false); } catch { /* no audio yet */ } };
/** Notes of a scale as MIDI numbers rising from the tonic near middle C. */
export const up = (ps: Pitch[]) => { const out: number[] = []; let last = -1; for (const p of ps) { let m = midi({ ...p, o: 4 }); while (m <= last) m += 12; out.push(m); last = m; } return out; };

// ---------- shared facts (the cheat sheets and the flash cards read the same tables) ----------
export const LENGTHS: { name: string; beats: number; code: string; count: string }[] = [
  { name: 'Whole note', beats: 4, code: '4', count: '1 2 3 4' }, { name: 'Dotted half note', beats: 3, code: '3', count: '1 2 3' },
  { name: 'Half note', beats: 2, code: '2', count: '1 2' }, { name: 'Dotted quarter note', beats: 1.5, code: '1.5', count: '1 (and) 2' },
  { name: 'Quarter note', beats: 1, code: '1', count: '1' }, { name: 'Eighth note', beats: 0.5, code: '0.5', count: 'two fit in one beat: 1 and' },
  { name: 'Sixteenth note', beats: 0.25, code: '0.25', count: 'four fit in one beat: 1 e and a' },
];
export const beatsText = (b: number) => (b === 0.5 ? 'half a beat' : b === 0.25 ? 'a quarter of a beat' : b === 1 ? '1 beat' : `${b === 1.5 ? '1½' : b} beats`);
export const WHITE = ['C', 'D', 'E', 'F', 'G', 'A', 'B'], BLACKS: [number, string, string][] = [[61, 'C#', 'Db'], [63, 'D#', 'Eb'], [66, 'F#', 'Gb'], [68, 'G#', 'Ab'], [70, 'A#', 'Bb']];
export const WHITE_TIP: Record<string, string> = { C: 'just left of the two black keys', D: 'between the two black keys', E: 'just right of the two black keys', F: 'just left of the three black keys', G: 'between the first two of the three black keys', A: 'between the last two of the three black keys', B: 'just right of the three black keys' };
export const MAJ = allKeys(false), MIN = allKeys(true);
export const sig = (name: string) => { const a = mkKey(name).acc; return a === 0 ? 'no sharps or flats' : `${Math.abs(a)} ${a > 0 ? 'sharp' : 'flat'}${Math.abs(a) > 1 ? 's' : ''}`; };
export const SHARPS = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
export const sigNotes = (name: string) => { const a = mkKey(name).acc; return (a > 0 ? SHARPS.slice(0, a).map((x) => x + '♯') : [...SHARPS].reverse().slice(0, -a).map((x) => x + '♭')).join(' '); };
export const relMinor = (major: string) => pname(addInterval(mkKey(major).tonic, -2, -3)) + 'm';
export const STEP_PATTERN: Record<string, string> = { major: 'W W H W W W H', minor: 'W H W W H W W', harmonic: 'W H W W H W+H H', melodic: 'W H W W W W H (going up)' };
export const ROOTS12 = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const IV_LIST = ['m2', 'M2', 'm3', 'M3', 'P4', 'A4', 'P5', 'm6', 'M6', 'm7', 'M7', 'P8'];
export const FORMULA: Record<string, string> = { maj: '1 3 5', min: '1 ♭3 5', dim: '1 ♭3 ♭5', aug: '1 3 ♯5', maj7: '1 3 5 7', dom7: '1 3 5 ♭7', min7: '1 ♭3 5 ♭7', hdim7: '1 ♭3 ♭5 ♭7', dim7: '1 ♭3 ♭5 𝄫7' };
export const TREBLE = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5', 'D5', 'E5', 'F5', 'G5', 'A5'], BASS = ['E2', 'F2', 'G2', 'A2', 'B2', 'C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4'];

export const percFree = (text: string): Passage => ({ key: 'C', time: [1, 4], tempo: 80, free: true, staves: [{ clef: 'percussion', notes: parseNotes(text) }] });
export const cellText = (d: number[]) => d.map((x) => (x < 0 ? `r/${-x}` : Math.abs(x - 1 / 3) < 1e-6 ? 'B4/t' : `B4/${x}`)).join(' ');
// ---------- flash cards ----------
export interface Face { text?: string; sub?: string; score?: Passage; showTime?: boolean; kb?: number[]; play?: number[]; chord?: boolean }
export interface Card { id: string; front: Face; back: Face; /** full save key, set on cards gathered from several decks */ key?: string }
export interface Deck { id: string; name: string; blurb: string; cards: Card[] }
export const kbCard = (m: number, name: string): Card => ({ id: String(m), front: { text: 'Which key is marked?', kb: [m] }, back: { text: name, kb: [m], play: [m] } });
export const DECKS: Deck[] = [
  { id: 'markings', name: 'Score markings', blurb: 'Dynamics, tempo words, touch and road-map signs.', cards: MARKINGS.map((m) => ({ id: m.id, front: m.staff ? { text: 'What does this marking mean?', score: { ...mk('r'), free: true, staves: [{ clef: 'treble', notes: parseNotes(m.staff) }] } } : { text: m.sym, sub: 'What does it mean?' }, back: { text: m.meaning, sub: m.name } })) },
  { id: 'cells', name: 'Rhythm cells', blurb: 'See one beat of rhythm, say how it is counted.', cards: CELLS.map((c) => ({ id: c.id, front: { text: 'How is this beat counted?', score: percFree(cellText(c.d)), showTime: false }, back: { text: c.count } })) },
  { id: 'lengths', name: 'Note and rest lengths', blurb: 'See a note or rest, say its name and how long it lasts.', cards: [
    ...LENGTHS.map((l) => ({ id: 'n' + l.code, front: { text: 'What is this note, and how long is it?', score: freeP(`B4/${l.code}`) }, back: { text: l.name, sub: `${beatsText(l.beats)} · count: ${l.count}` } })),
    ...LENGTHS.filter((l) => l.beats !== 3 && l.beats !== 1.5).map((l) => ({ id: 'r' + l.code, front: { text: 'What is this rest, and how long is it?', score: freeP(`r/${l.code}`) }, back: { text: l.name.replace('note', 'rest'), sub: `${beatsText(l.beats)} of silence` } })),
  ] },
  { id: 'keys', name: 'Keys on the keyboard', blurb: 'A key is marked. Name it.', cards: [...WHITE.map((w) => kbCard(midi(P(w + '4')), w)), ...BLACKS.map(([m, s, f]) => kbCard(m, `${pretty(s)} or ${pretty(f)}`))] },
  { id: 'treble', name: 'Treble clef notes', blurb: 'A note on the treble staff. Name it.', cards: TREBLE.map((n) => ({ id: n, front: { text: 'Which note is this?', score: freeP(n + '/4') }, back: { text: n[0], sub: n === 'C4' ? 'Middle C' : undefined, kb: [midi(P(n))], play: [midi(P(n))] } })) },
  { id: 'bass', name: 'Bass clef notes', blurb: 'A note on the bass staff. Name it.', cards: BASS.map((n) => ({ id: n, front: { text: 'Which note is this?', score: freeP(n + '/4', { clef: 'bass' }) }, back: { text: n[0], sub: n === 'C4' ? 'Middle C' : undefined, kb: [midi(P(n))], play: [midi(P(n))] } })) },
  { id: 'sigs', name: 'Key signatures', blurb: 'See a key signature, name the major and minor key.', cards: MAJ.map((k) => ({ id: k, front: { text: 'Which keys have this signature?', score: mk('r/4', { key: k }), showTime: false }, back: { text: `${keyLabel(k)} · ${keyLabel(relMinor(k))}`, sub: `${sig(k)}${sigNotes(k) ? ': ' + sigNotes(k) : ''}` } })) },
  { id: 'major', name: 'Major scales', blurb: 'Name the seven notes of each major scale.', cards: MAJ.map((k) => { const ps = scale(P(k + '4'), 'major'); return { id: k, front: { text: `${pretty(k)} major scale`, sub: 'Say the notes in order' }, back: { text: names(ps), sub: sig(k), kb: up(ps), play: [...up(ps), up(ps)[0] + 12] } }; }) },
  { id: 'minor', name: 'Natural minor scales', blurb: 'Name the seven notes of each minor scale.', cards: MIN.map((k) => { const t = k.replace(/m$/, ''), ps = scale(P(t + '4'), 'minor'); return { id: k, front: { text: `${pretty(t)} minor scale`, sub: 'Natural minor. Say the notes in order' }, back: { text: names(ps), sub: sig(k), kb: up(ps), play: [...up(ps), up(ps)[0] + 12] } }; }) },
  { id: 'intervals', name: 'Intervals', blurb: 'How many half steps is each interval?', cards: IV_LIST.map((n) => { const [st, se] = IVS[n], b = addInterval(P('C4'), st, se); return { id: n, front: { text: ivLong(n), sub: 'How many half steps? What is it above C?' }, back: { text: `${se} half step${se === 1 ? '' : 's'}`, sub: `C to ${pretty(pname(b))}`, kb: [60, midi(b)], play: [60, midi(b)] } }; }) },
  { id: 'chordtypes', name: 'Chord types', blurb: 'The recipe for each kind of chord.', cards: Object.entries(QUAL).map(([id, q]) => { const ps = chordTones(P('C4'), id); return { id, front: { text: `${q.name} chord`, sub: `Written C${q.sym}. Which scale degrees?` }, back: { text: FORMULA[id], sub: `C${q.sym}: ${names(ps)}`, kb: up(ps), play: up(ps), chord: true } }; }) },
  { id: 'triads', name: 'Major and minor triads', blurb: 'Name the three notes of each chord.', cards: ROOTS12.flatMap((r) => (['maj', 'min'] as const).map((q) => { const ps = chordTones(P(r + '4'), q); return { id: r + q, front: { text: `${pretty(r)} ${q === 'maj' ? 'major' : 'minor'}`, sub: 'Which three notes?' }, back: { text: names(ps), kb: up(ps), play: up(ps), chord: true } }; })) },
];
export type CardSave = { cards?: Record<string, number>; cardDue?: Record<string, number> };
export const DAY = 86400000;
/** Days until a card comes back, by how many times running it was known. A miss sends it back to the start. */
export const CARD_GAPS = [0, 1, 3, 7, 16, 35, 70];
export const keyOf = (d: Deck, c: Card) => c.key ?? `${d.id}:${c.id}`;
export const box = (s: CardSave, d: string, c: string) => s.cards?.[`${d}:${c}`] ?? 0;
/** Every card that has been studied before and is due again, across all decks. Cards never studied are not counted. */
export function dueCards(s: CardSave, now = Date.now()): Card[] {
  const out: Card[] = [];
  for (const d of DECKS) for (const c of d.cards) { const k = `${d.id}:${c.id}`; if (s.cards && k in s.cards && (s.cardDue?.[k] ?? 0) <= now) out.push({ ...c, id: k, key: k }); }
  return out;
}
export const cardsDue = (s: CardSave, now = Date.now()) => dueCards(s, now).length;
export const deckDue = (s: CardSave, d: Deck, now = Date.now()) => d.cards.filter((c) => { const k = `${d.id}:${c.id}`; return s.cards && k in s.cards && (s.cardDue?.[k] ?? 0) <= now; }).length;
/** Cards you have got right twice running count as known. */
export const deckKnown = (s: CardSave, d: Deck) => d.cards.filter((c) => box(s, d.id, c.id) >= 2).length;
