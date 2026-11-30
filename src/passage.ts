// The shared music model: a Passage feeds notation, audio and grading.
import { Pitch, P, midi } from './music';

/** d in quarter-note beats. `hidden` marks the unseen rest that fills out a pickup (anacrusis) bar: it keeps the timing but is not drawn. */
export interface PNote { p: Pitch[]; d: number; rest?: boolean; tie?: boolean; sym?: string; hidden?: boolean; fing?: number[]; dyn?: string; art?: 'stacc' | 'accent' | 'ten'; slur?: 'start' | 'end'; repStart?: boolean; repEnd?: boolean; ferm?: boolean; tup?: boolean }
export interface StaffP { clef: 'treble' | 'bass' | 'percussion'; notes: PNote[] }
/** `swing`: eighth notes are written evenly but played long-short (the off-beat eighth lands two thirds of the way through the beat). */
export interface Passage { key: string; time: [number, number]; tempo: number; staves: StaffP[]; free?: boolean; title?: string; harm?: number[][]; swing?: boolean }

export const barLen = (t: [number, number]) => (t[0] * 4) / t[1];

/**
 * Compact text notation: `C4 D4/2 r/1 [C4 E4 G4]/2 E4/1.5~ E4/0.5:Am`. Default length 1 beat; a lone `|` is ignored.
 * Markings: `@3` finger (chords `@1,3,5`), suffix `!` staccato, `>` accent, `_` tenuto, `^` fermata; `(` before a note
 * starts a slur and `)` after one ends it; `{mf}` sets a dynamic on the next note; `|:` and `:|` are repeat signs;
 * `x/3` is the hidden lead-in of a pickup bar.
 */
export function parseNotes(text: string): PNote[] {
  const out: PNote[] = [];
  const tokens = text.replace(/\[([^\]]+)\]/g, (m) => m.replace(/\s+/g, ',')).split(/\s+/).filter(Boolean);
  const re = /^(\()?(?:\[([^\]]+)\]|(r|x|[A-G](?:##|#|bb|b)?-?\d))(?:\/([\d.]+|t|qt))?(~)?(?:@([\d,]+))?([!>_^]*)(\))?(?::(\S+))?$/;
  let dyn: string | undefined, repStart = false;
  for (const tok of tokens) {
    if (tok === '|') continue;
    if (tok === '|:') { repStart = true; continue; }
    if (tok === ':|') { if (out.length) out[out.length - 1].repEnd = true; continue; }
    const dm = /^\{(\w+)\}$/.exec(tok); if (dm) { dyn = dm[1]; continue; }
    const m = re.exec(tok); if (!m) continue;
    // `/t` is an eighth-note triplet (a third of a beat), `/qt` a quarter-note triplet (two thirds)
    const d = m[4] === 't' ? 1 / 3 : m[4] === 'qt' ? 2 / 3 : m[4] ? parseFloat(m[4]) : 1;
    let n: PNote;
    if (m[3] === 'r') n = { p: [], d, rest: true };
    else if (m[3] === 'x') n = { p: [], d, rest: true, hidden: true };
    else {
      const p = (m[2] ? m[2].split(',').filter(Boolean) : [m[3]]).map(P).sort((a, b) => midi(a) - midi(b));
      n = { p, d, tie: !!m[5] || undefined, sym: m[9] };
      if (m[6]) n.fing = m[6].split(',').map(Number);
      const marks = m[7] ?? '';
      if (marks.includes('!')) n.art = 'stacc'; else if (marks.includes('>')) n.art = 'accent'; else if (marks.includes('_')) n.art = 'ten';
      if (marks.includes('^')) n.ferm = true;
      if (m[1]) n.slur = 'start'; if (m[8]) n.slur = 'end';
    }
    if (m[4] === 't' || m[4] === 'qt') n.tup = true;
    if (dyn && !n.rest) { n.dyn = dyn; dyn = undefined; }
    if (repStart) { n.repStart = true; repStart = false; }
    out.push(n);
  }
  return out;
}
export function mk(text: string, o: Partial<Passage> & { clef?: StaffP['clef']; bass?: string } = {}): Passage {
  const staves: StaffP[] = [{ clef: o.clef ?? 'treble', notes: parseNotes(text) }];
  if (o.bass) staves.push({ clef: 'bass', notes: parseNotes(o.bass) });
  return { key: o.key ?? 'C', time: o.time ?? [4, 4], tempo: o.tempo ?? 80, staves, free: o.free, title: o.title };
}
export const totalBeats = (notes: PNote[]) => notes.reduce((s, n) => s + n.d, 0);

export interface Onset { t: number; midis: number[]; d: number; staff: number; i: number }
/** Sounding onsets in beats. Tied continuations and rests produce none. */
export function onsets(p: Passage): Onset[] {
  const out: Onset[] = [];
  p.staves.forEach((st, s) => {
    let t = 0, tied = false;
    st.notes.forEach((n, i) => {
      if (!n.rest && !tied) {
        let d = n.d; // extend through ties
        for (let j = i; st.notes[j]?.tie && st.notes[j + 1]; j++) d += st.notes[j + 1].d;
        // swing: an eighth on the off-beat is played late, two thirds of the way through the beat
        const off = p.swing && Math.abs(t - Math.floor(t) - 0.5) < 1e-6 && Math.abs(n.d - 0.5) < 1e-6;
        out.push({ t: off ? t + 1 / 6 : t, midis: n.p.map(midi), d, staff: s, i });
      }
      tied = !!n.tie && !n.rest; t += n.d;
    });
  });
  return out.sort((a, b) => a.t - b.t || a.staff - b.staff);
}
/** Split one staff into measures, keeping each note's original index. */
export function measures(notes: PNote[], len: number): { n: PNote; i: number }[][] {
  const out: { n: PNote; i: number }[][] = [[]]; let t = 0;
  notes.forEach((n, i) => {
    if (t >= len - 1e-6) { out.push([]); t = 0; }
    out[out.length - 1].push({ n, i }); t += n.d;
  });
  return out;
}
export function describe(p: Passage): string {
  return p.staves.map((st) => `${st.clef} staff: ` + st.notes.filter((n) => !n.hidden).map((n) => (n.rest ? 'rest' : n.p.map((x) => 'CDEFGAB'[x.l] + (x.a > 0 ? ' sharp' : x.a < 0 ? ' flat' : '') + x.o).join(' and '))).join(', ')).join('. ');
}
