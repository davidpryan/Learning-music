import './synth-setup';
import { describe, it, expect } from 'vitest';
import { key, midi, mulberry, pc } from '../src/music';
import { barLen, measures, onsets, totalBeats, parseNotes } from '../src/passage';
import { TUNES, LEAD_TUNES } from '../src/content/tunes';
import { chordPlan, tuneNotes, accompany, earPhrases, transpose, planLevel, symDegree, ACC_STYLES, styleFits } from '../src/leadsheet';
import { gradePerform } from '../src/grade';
import { EX, exParams } from '../src/exercises';

describe('tunes', () => {
  it('every tune parses, and every lead-sheet tune is whole bars with chords of its key', () => {
    expect(TUNES.length).toBeGreaterThanOrEqual(20); expect(LEAD_TUNES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(TUNES.map((t) => t.id)).size).toBe(TUNES.length);
    for (const t of TUNES) for (const ph of t.phrases) expect(parseNotes(ph).length, t.id).toBeGreaterThan(0);
    for (const t of LEAD_TUNES) {
      const bl = barLen(t.time);
      for (const ph of t.phrases) expect(totalBeats(parseNotes(ph)) % bl, `${t.id}: ${ph}`).toBe(0);
      const notes = tuneNotes(t), plan = chordPlan(key(t.key), notes, t.time);
      expect(plan, t.id).toBeTruthy(); expect(plan!.length).toBe(totalBeats(notes) / bl);
    }
  });
  it('reads chord symbols as degrees, and stages tunes by their chords', () => {
    const C = key('C');
    expect(['C', 'Dm', 'F', 'G', 'G7', 'Am'].map((x) => symDegree(C, x))).toEqual([0, 1, 3, 4, 4, 5]);
    expect(symDegree(C, 'D')).toBe(-1); expect(symDegree(key('Am'), 'E')).toBe(4);
    const lv = (id: string) => { const t = LEAD_TUNES.find((x) => x.id === id)!; return planLevel(chordPlan(key(t.key), tuneNotes(t), t.time)!); };
    expect(lv('mary')).toBe(1); expect(lv('twinkle')).toBe(2); expect(lv('auclair')).toBe(3);
  });
  it('transposes with the right spelling', () => {
    const n = transpose(parseNotes('E4 D4 C4 F4'), 'C', 'Bb');
    expect(n.map((x) => x.p[0]).map((p) => 'CDEFGAB'[p.l] + (p.a < 0 ? 'b' : '') + p.o)).toEqual(['D5', 'C5', 'Bb4', 'Eb5']);
  });
});

describe('accompanying', () => {
  it('the left hand fills exactly the melody, in every style that fits', () => {
    for (const t of LEAD_TUNES) for (const st of ACC_STYLES) {
      if (!styleFits(st, t.time)) continue;
      const k = key(t.key), mel = tuneNotes(t), p = accompany(k, mel, chordPlan(k, mel, t.time)!, t.time, 66, st);
      expect(totalBeats(p.staves[1].notes), `${t.id} ${st}`).toBeCloseTo(totalBeats(mel), 6);
      const ms = measures(p.staves[1].notes, barLen(t.time));
      ms.forEach((m) => expect(m.reduce((a, x) => a + x.n.d, 0), `${t.id} ${st}`).toBeCloseTo(barLen(t.time), 6));
      expect(p.staves[0].notes.some((n) => n.sym)).toBe(true);
    }
  });
  it('R10 stages: written out at levels 1 to 3, symbols only after, and the chosen style is used', () => {
    for (let lv = 1; lv <= 5; lv++) for (let seed = 1; seed <= 60; seed++) {
      const q = EX.R10.gen(exParams('R10', { level: lv }), mulberry(seed * 31 + lv));
      if (q.answer.kind !== 'perform') throw new Error('not perform');
      const full = q.answer.expect ?? q.answer.passage;
      expect(full.staves.length).toBe(2); expect(q.answer.passage.staves.length).toBe(lv <= 3 ? 2 : 1);
      expect(!!q.answer.lhFree).toBe(lv > 3);
      expect(totalBeats(full.staves[1].notes)).toBeCloseTo(totalBeats(full.staves[0].notes), 6);
      if (lv === 1) expect(q.item).toBe('acc:1:root');
    }
    for (const style of ['waltz', 'alberti', 'brokenFifth']) for (let seed = 1; seed <= 20; seed++) {
      const q = EX.R10.gen(exParams('R10', { level: 5, style }), mulberry(seed));
      expect(q.item).toBe('acc:5:' + style);
    }
    let tunes = 0; for (let seed = 1; seed <= 60; seed++) if (/·/.test(EX.R10.gen(exParams('R10', { level: 2, source: 'tune' }), mulberry(seed)).sub ?? '')) tunes++;
    expect(tunes).toBe(60);
  });
  it('a left hand graded in any octave still needs the right note', () => {
    const exp = [{ t: 0, midi: 64, id: 'm' }, { t: 0, midi: 48, id: 'l', free: true }];
    expect(gradePerform(exp, [{ t: 0, midi: 64 }, { t: 5, midi: 36 }], 75, 500).pitchPct).toBe(1);
    expect(gradePerform(exp, [{ t: 0, midi: 64 }, { t: 5, midi: 38 }], 75, 500).pitchPct).toBe(0.5);
    expect(gradePerform([{ t: 0, midi: 48, id: 'l' }], [{ t: 5, midi: 36 }], 75, 500).pitchPct).toBe(0);
  });
});

describe('tunes by ear', () => {
  it('each level has a choice of phrases, the low levels name the first note, level 4 moves key', () => {
    const all = earPhrases(TUNES);
    expect(all.filter((x) => x.i === 0 && x.ms.length <= 6 && x.span <= 7).length).toBeGreaterThanOrEqual(8);
    expect(all.filter((x) => x.ms.length <= 8 && x.span <= 9).length).toBeGreaterThanOrEqual(20);
    for (let lv = 1; lv <= 4; lv++) for (const part of ['start', 'any', 'next']) for (let seed = 1; seed <= 40; seed++) {
      const q = EX.E11.gen(exParams('E11', { level: lv, part }), mulberry(seed * 17 + lv));
      if (q.answer.kind !== 'steps') throw new Error('not steps');
      const ms = q.answer.steps.map((s) => s[0]);
      if (lv === 1) expect(ms.length).toBeLessThanOrEqual(6);
      if (lv <= 2) expect(q.sub).toMatch(/starts on/); else expect(q.sub).toMatch(/major|minor/);
      expect(Math.max(...ms)).toBeLessThanOrEqual(84); expect(Math.min(...ms)).toBeGreaterThanOrEqual(53);
    }
    // the same tune, the same phrase: the reveal matches the answer
    const q = EX.E11.gen(exParams('E11', { level: 3 }), mulberry(5));
    if (q.answer.kind === 'steps') expect(onsets(q.reveal!.passage).map((o) => o.midis[0])).toEqual(q.answer.steps.map((s) => s[0]));
  });
  it('phrase by phrase walks through one tune', () => {
    const seen: string[] = [];
    for (let i = 0; i < 4; i++) seen.push(EX.E11.gen(exParams('E11', { level: 3, part: 'next' }), mulberry(100 + i)).item);
    const [t0] = seen[0].split(':').slice(1);
    expect(seen[1].startsWith('tune:' + t0 + ':') || seen[0].endsWith(':0') === false).toBe(true);
    expect(seen.map((x) => +x.split(':')[2])).not.toEqual([0, 0, 0, 0]);
  });
  it('level 4 plays the tune in another key', () => {
    let moved = 0;
    for (let seed = 1; seed <= 30; seed++) { const q = EX.E11.gen(exParams('E11', { level: 4 }), mulberry(seed)); if (q.answer.kind === 'steps' && !/C major/.test(q.sub!)) moved++; }
    expect(moved).toBeGreaterThan(20); expect(pc(midi({ l: 0, a: 0, o: 4 }))).toBe(0);
  });
});
