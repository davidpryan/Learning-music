// Mic chord check, tested on synthesised piano-like tones: decaying, slightly sharp (inharmonic) partials.
import { describe, it, expect } from 'vitest';
import { checkChord, magSpectrum } from '../src/chord';

const SR = 48000, N = 8192;
let seed = 7; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
/** One piano-ish note: partial h at h*f0*sqrt(1+B h^2), amplitude falling with h, higher partials dying faster. */
function tone(out: Float64Array, m: number, amp = 1, o: { B?: number; cents?: number; weakFund?: boolean; start?: number } = {}) {
  const B = o.B ?? 0.0004, f0 = 440 * Math.pow(2, (m - 69 + (o.cents ?? 0) / 100) / 12), st = o.start ?? 0;
  for (let h = 1; h <= 16; h++) {
    const f = h * f0 * Math.sqrt(1 + B * h * h); if (f > SR / 2.2) break;
    let a = amp / Math.pow(h, 1.1); if (o.weakFund && h === 1) a *= 0.15;
    const ph = rnd() * 2 * Math.PI, dec = 1.5 + 0.9 * h;
    for (let i = st; i < out.length; i++) { const t = (i - st) / SR; out[i] += a * Math.min(1, t / 0.004) * Math.exp(-dec * t) * Math.sin(2 * Math.PI * f * t + ph); }
  }
}
function noise(out: Float64Array, level: number) { for (let i = 0; i < out.length; i++) out[i] += level * (rnd() * 2 - 1); }
function sig(notes: (number | [number, number, object?])[], noiseLevel = 0.002) {
  const x = new Float64Array(N);
  notes.forEach((n) => (Array.isArray(n) ? tone(x, n[0], n[1], n[2] as any) : tone(x, n, 1)));
  noise(x, noiseLevel); return x;
}
const C4 = 60, E4 = 64, F4 = 65, G4 = 67, C3 = 48, G3 = 55, C5 = 72, E3 = 52;

describe('mic chord check', () => {
  it('finds the peak of a pure tone in the spectrum', () => {
    const x = new Float64Array(N); for (let i = 0; i < N; i++) x[i] = Math.sin((2 * Math.PI * 1000 * i) / SR);
    const { mag, binHz } = magSpectrum(x, SR); let k = 0; mag.forEach((v, i) => { if (v > mag[k]) k = i; });
    expect(Math.abs(k * binHz - 1000)).toBeLessThan(binHz);
  });
  it('accepts a full triad', () => {
    const r = checkChord(sig([C4, E4, G4]), SR, [C4, E4, G4]);
    expect(r.present).toEqual([true, true, true]); expect(r.extras).toEqual([]);
  });
  it('accepts a two-hand chord with a soft inner voice', () => {
    const r = checkChord(sig([[C3, 1], [G3, 0.6], [E4, 0.4], [C5, 1]]), SR, [C3, G3, E4, C5]);
    expect(r.present).toEqual([true, true, true, true]); expect(r.extras).toEqual([]);
  });
  it('notices a missing note', () => {
    const r = checkChord(sig([C4, G4]), SR, [C4, E4, G4]);
    expect(r.present).toEqual([true, false, true]); expect(r.extras).toEqual([]);
  });
  it('notices a wrong note a semitone away', () => {
    const r = checkChord(sig([C4, F4, G4]), SR, [C4, E4, G4]);
    expect(r.present).toEqual([true, false, true]); expect(r.extras).toEqual([F4]);
  });
  it('is not fooled by octaves: the upper note alone does not prove the lower one', () => {
    const r = checkChord(sig([C4]), SR, [C3, C4]);
    expect(r.present).toEqual([false, true]);
  });
  it('is not fooled by octaves: the lower note alone does not prove the upper one', () => {
    const r = checkChord(sig([C3]), SR, [C3, C4]);
    expect(r.present).toEqual([true, false]);
  });
  it('hears both notes of an octave', () => {
    const r = checkChord(sig([C3, C4]), SR, [C3, C4]);
    expect(r.present).toEqual([true, true]);
  });
  it('copes with stiff strings, an out-of-tune piano and a weak low fundamental', () => {
    const r = checkChord(sig([[E3, 1, { B: 0.001, weakFund: true, cents: -20 }], [G3, 0.8, { B: 0.001, cents: 15 }], [C4, 0.8, { B: 0.0008, cents: -10 }]]), SR, [E3, G3, C4]);
    expect(r.present).toEqual([true, true, true]); expect(r.extras).toEqual([]);
  });
  it('hears nothing in noise alone', () => {
    const x = new Float64Array(N); noise(x, 0.05);
    const r = checkChord(x, SR, [C4, E4, G4]);
    expect(r.present).toEqual([false, false, false]); expect(r.extras).toEqual([]);
  });
  it('still works with a fair amount of room noise', () => {
    const r = checkChord(sig([C4, E4, G4], 0.08), SR, [C4, E4, G4]);
    expect(r.present).toEqual([true, true, true]);
    const r2 = checkChord(sig([C4, G4], 0.08), SR, [C4, E4, G4]);
    expect(r2.present).toEqual([true, false, true]);
  });
  it('does not count held notes it was told about as wrong', () => {
    const r = checkChord(sig([[C3, 0.7], G4, [C5, 0.9]]), SR, [G4, C5], { ignore: [C3] });
    expect(r.present).toEqual([true, true]); expect(r.extras).toEqual([]);
    const r2 = checkChord(sig([[C3, 0.7], G4, [C5, 0.9]]), SR, [G4, C5]);
    expect(r2.extras).toEqual([C3]);
  });
  it('checks a single note too', () => {
    expect(checkChord(sig([E4]), SR, [E4]).present).toEqual([true]);
    const r = checkChord(sig([F4]), SR, [E4]); expect(r.present).toEqual([false]); expect(r.extras).toEqual([F4]);
  });
  it('handles a shorter frame and 44.1 kHz', () => {
    // the same samples read as 44.1 kHz are simply a chord about 1.5 semitones lower: D#4 G4 A#4 read as C4 E4 G4 is wrong
    const x = sig([C4, E4, G4]);
    expect(checkChord(x, 44100, [C4, E4, G4]).present).not.toEqual([true, true, true]);
    const r = checkChord(sig([C4, E4, G4]).subarray(0, 4096), SR, [C4, E4, G4]);
    expect(r.present).toEqual([true, true, true]);
  });
});

describe('mic chord check, many random chords', () => {
  // Random two- to four-note chords between C3 and C6 with uneven levels, stiff strings, a slightly
  // out-of-tune piano and room noise. Rates, not perfection: the check is approximate.
  const trial = (kind: 'full' | 'missing' | 'wrong') => {
    const n = 2 + Math.floor(rnd() * 3), notes = new Set<number>();
    while (notes.size < n) notes.add(48 + Math.floor(rnd() * 36));
    const exp = [...notes], played = [...exp];
    const drop = Math.floor(rnd() * n);
    let wrong = -1;
    if (kind === 'missing') played.splice(drop, 1);
    if (kind === 'wrong') { wrong = exp[drop] + (rnd() < 0.5 ? 1 : 2) * (rnd() < 0.5 ? -1 : 1); if (notes.has(wrong)) return null; played[drop] = wrong; }
    const x = new Float64Array(N), cents = (rnd() - 0.5) * 30;
    played.forEach((m) => tone(x, m, 0.45 + rnd() * 0.55, { B: 0.0002 + rnd() * 0.0008, cents: cents + (rnd() - 0.5) * 10, weakFund: m < 52 }));
    noise(x, 0.03);
    return { r: checkChord(x, SR, exp), drop, wrong };
  };
  it('hears every note of most full chords and rarely calls one wrong', () => {
    let allHeard = 0, falseWrong = 0, total = 0;
    for (let i = 0; i < 150; i++) { const t = trial('full')!; total++; if (t.r.present.every(Boolean)) allHeard++; if (t.r.extras.length) falseWrong++; }
    expect(allHeard / total).toBeGreaterThan(0.95); expect(falseWrong / total).toBeLessThan(0.05);
  });
  it('notices most missing notes', () => {
    let caught = 0, total = 0;
    for (let i = 0; i < 150; i++) { const t = trial('missing')!; total++; if (!t.r.present[t.drop]) caught++; }
    expect(caught / total).toBeGreaterThan(0.95);
  });
  it('notices most wrong notes', () => {
    let caught = 0, named = 0, total = 0;
    for (let i = 0; i < 200 && total < 150; i++) { const t = trial('wrong'); if (!t) continue; total++; if (!t.r.present[t.drop]) caught++; if (t.r.extras.includes(t.wrong)) named++; }
    expect(caught / total).toBeGreaterThan(0.93); expect(named / total).toBeGreaterThan(0.8);
  });
});

describe('chord grouping for the performer', () => {
  it('merges notes that start together across staves', async () => {
    const { groupOnsets, nearestGroup } = await import('../src/chord');
    const g = groupOnsets([{ t: 0, midis: [60, 64] }, { t: 0, midis: [48] }, { t: 1, midis: [62] }, { t: 1, midis: [62] }]);
    expect(g).toEqual([{ t: 0, midis: [60, 64, 48] }, { t: 1, midis: [62] }]);
    expect(nearestGroup(g, 0.4)).toBe(0); expect(nearestGroup(g, 0.6)).toBe(1); expect(nearestGroup([], 1)).toBe(-1);
  });
});

describe('grading a chord with one wrong note', () => {
  it('marks only that note wrong, not the right note after it', async () => {
    const { gradePerform } = await import('../src/grade');
    const exp = [65, 69, 72].map((m, i) => ({ t: 0, midi: m, id: `0:0:${i}` }));
    const g = gradePerform(exp, [{ t: 10, midi: 65 }, { t: 10, midi: 72 }, { t: 10, midi: 70 }], 100, 500);
    expect(g.marks).toEqual({ '0:0:0': 'ok', '0:0:1': 'wrong', '0:0:2': 'ok' }); expect(g.extras).toBe(0);
  });
});
