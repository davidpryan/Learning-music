// Build-time check of the piece library: every piece must parse cleanly, fill its bars, sit in a playable range,
// mostly use the notes of its key, and say where it came from and under what licence.
import { describe, it, expect } from 'vitest';
import { LIBRARY, pieceById, STYLE_NAME } from '../src/content/library';
import { PIECES } from '../src/content/pieces';
import { parseNotes, barLen, measures, totalBeats } from '../src/passage';
import { key as mkKey, keyScale, scale, midi, pc } from '../src/music';
import { LEVELS } from '../src/gen';

const DRAWABLE = [6, 4, 3, 2, 1.5, 1, 0.75, 0.5, 0.25, 1 / 3, 2 / 3];
const close = (a: number, b: number) => Math.abs(a - b) < 1e-6;
/** Every token must be understood: a lone bar line, a repeat sign, a dynamic, or a note, chord or rest. */
function badTokens(text: string): string[] {
  const toks = text.replace(/\[([^\]]+)\]/g, (m) => m.replace(/\s+/g, ',')).split(/\s+/).filter(Boolean);
  return toks.filter((t) => !(t === '|' || t === '|:' || t === ':|' || /^\{\w+\}$/.test(t) || parseNotes(t).length === 1));
}
function keyPcs(name: string): Set<number> {
  const k = mkKey(name), s = new Set(keyScale(k).map((p) => pc(midi(p))));
  // minor keys use the raised sixth and seventh as well
  if (k.minor) for (const t of ['harmonic', 'melodic']) for (const p of scale(k.tonic, t)) s.add(pc(midi(p)));
  return s;
}

describe('piece library', () => {
  it('has at least eight pieces at every level, a good share in minor keys, and unique ids', () => {
    expect(LIBRARY.length).toBeGreaterThanOrEqual(150);
    expect(new Set(LIBRARY.map((p) => p.id)).size).toBe(LIBRARY.length);
    for (let lv = 1; lv <= 8; lv++) expect(LIBRARY.filter((p) => p.level === lv).length, `level ${lv}`).toBeGreaterThanOrEqual(8);
    expect(LIBRARY.filter((p) => mkKey(p.passage.key).minor).length, 'minor-key pieces').toBeGreaterThanOrEqual(15);
    // minor keys turn up before the last levels too
    expect(LIBRARY.filter((p) => mkKey(p.passage.key).minor && p.level >= 4 && p.level <= 7).length, 'minor-key pieces at levels 4-7').toBeGreaterThanOrEqual(15);
  });

  it('keeps level 1 in the first hand position and level 3 within reach of one hand', () => {
    for (const p of LIBRARY.filter((x) => x.level === 1)) {
      expect(p.passage.time, p.id).toEqual([4, 4]);
      expect(p.passage.staves.length, p.id).toBe(1);
      const st = p.passage.staves[0], lo = st.clef === 'bass' ? 48 : 60;
      for (const n of st.notes) {
        expect([1, 2, 4].includes(n.d) || n.rest, `${p.id}: only quarter, half and whole notes`).toBe(true);
        for (const x of n.p) { expect(midi(x), `${p.id}: C position`).toBeGreaterThanOrEqual(lo); expect(midi(x), `${p.id}: C position`).toBeLessThanOrEqual(lo + 7); }
      }
    }
    for (const p of LIBRARY.filter((x) => x.level === 3)) expect(p.passage.staves.length, p.id).toBe(1);
  });

  it('keeps every original piece under its old id, so saved progress still matches', () => {
    for (const p of PIECES) { const l = pieceById(p.id); expect(l, p.id).toBeTruthy(); expect(l!.passage).toBe(p.passage); }
  });

  for (const p of LIBRARY) {
    it(`${p.id}: parses, fills its bars, sits in range and in key, and is sourced`, () => {
      // ---- metadata ----
      expect(p.title.trim(), 'title').not.toBe('');
      expect(p.composer.trim(), 'composer').not.toBe('');
      expect(p.licence, 'licence').toMatch(/public domain/i);
      expect(p.source, 'source').toMatch(/^(https:\/\/|traditional$|Encoded )/);
      expect(p.notes.length, 'verification notes').toBeGreaterThan(20);
      expect(LEVELS[p.level], 'level matches a generator level').toBeTruthy();
      expect(STYLE_NAME[p.tags.style], 'style').toBeTruthy();
      expect(p.tags.key).toBe(p.passage.key);
      expect(p.tags.hands).toBe(p.passage.staves.length > 1 ? 'both' : p.passage.staves[0].clef === 'bass' ? 'lh' : 'rh');
      expect(p.passage.tempo).toBeGreaterThanOrEqual(40); expect(p.passage.tempo).toBeLessThanOrEqual(168);
      // ---- every token is understood ----
      expect(badTokens(p.text.rh), 'unreadable tokens (upper staff)').toEqual([]);
      if (p.text.lh) expect(badTokens(p.text.lh), 'unreadable tokens (lower staff)').toEqual([]);
      expect(p.passage.staves.length).toBe(p.text.lh ? 2 : 1);
      // ---- bars ----
      const len = barLen(p.passage.time), tot = p.passage.staves.map((s) => totalBeats(s.notes));
      if (tot[1] !== undefined) expect(tot[1], 'both staves the same length').toBeCloseTo(tot[0], 6);
      p.passage.staves.forEach((st, si) => {
        const first = st.notes[0];
        const lead = first?.hidden ? st.notes.filter((n, i) => n.hidden && st.notes.slice(0, i).every((m) => m.hidden)).reduce((a, n) => a + n.d, 0) : 0;
        expect(st.notes.slice(1).some((n, i) => n.hidden && !st.notes[i].hidden), 'hidden rests only at the start').toBe(false);
        const ms = measures(st.notes, len);
        ms.forEach((m, mi) => {
          const sum = m.reduce((a, x) => a + x.n.d, 0);
          if (mi < ms.length - 1) expect(sum, `staff ${si + 1} bar ${mi + 1} length`).toBeCloseTo(len, 6);
          else expect(close(sum, len) || (lead > 0 && close(sum + (len - lead), len)), `staff ${si + 1} last bar ${sum} (pickup ${len - lead})`).toBe(true);
        });
        for (const n of st.notes) expect(DRAWABLE.some((d) => close(d, n.d)) || n.hidden, `drawable length ${n.d}`).toBe(true);
        for (const n of st.notes) if (n.tup) expect(close(n.d, 1 / 3) || close(n.d, 2 / 3), 'triplet length').toBe(true);
      });
      // ---- range ----
      p.passage.staves.forEach((st, si) => {
        const ms = st.notes.flatMap((n) => (n.rest ? [] : n.p.map(midi))).sort((a, b) => a - b);
        expect(ms.length, `staff ${si + 1} has notes`).toBeGreaterThan(0);
        expect(ms[0], 'lowest note').toBeGreaterThanOrEqual(28); expect(ms[ms.length - 1], 'highest note').toBeLessThanOrEqual(96);
        const med = ms[Math.floor(ms.length / 2)];
        if (st.clef === 'treble') { expect(med, `treble staff ${si + 1} sits high enough`).toBeGreaterThanOrEqual(57); expect(ms[0], 'treble low').toBeGreaterThanOrEqual(43); }
        else { expect(med, `bass staff ${si + 1} sits low enough`).toBeLessThanOrEqual(62); expect(ms[ms.length - 1], 'bass high').toBeLessThanOrEqual(76); }
        // early levels stay within reach of one hand position or two
        if (p.level <= 4) expect(ms[ms.length - 1] - ms[0], 'span for an early level').toBeLessThanOrEqual(16);
      });
      // ---- key ----
      const pcs = keyPcs(p.passage.key), all = p.passage.staves.flatMap((st) => st.notes.flatMap((n) => (n.rest ? [] : n.p.map((x) => pc(midi(x))))));
      const fit = all.filter((x) => pcs.has(x)).length / all.length;
      expect(fit, 'share of notes in the key').toBeGreaterThanOrEqual(p.tags.style === 'classical' || p.tags.style === 'study' ? 0.8 : 0.9);
    });
  }

  it('finds pieces by id', () => {
    expect(pieceById('ode')?.title).toBe('Ode to Joy');
    expect(pieceById('nope')).toBeUndefined();
  });
});
