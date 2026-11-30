import './synth-setup';
import { describe, it, expect } from 'vitest';
import { key, midi, mulberry, pc, chordTones } from '../src/music';
import { barLen, measures, onsets, totalBeats, parseNotes } from '../src/passage';
import { TUNES, LEAD_TUNES, isMinor } from '../src/content/tunes';
import { chordPlan, tuneNotes, accompany, earPhrases, transpose, planLevel, symDegree, ACC_STYLES, styleFits, leadChord } from '../src/leadsheet';
import { gradePerform, gradeByEar, byEarText } from '../src/grade';
import * as store from '../src/store';
import { LESSONS } from '../src/content';
import * as sched from '../src/sched';
import { EX, exParams } from '../src/exercises';

describe('tunes', () => {
  it('every tune parses, and every lead-sheet tune is whole bars with chords of its key', () => {
    expect(TUNES.length).toBeGreaterThanOrEqual(20); expect(LEAD_TUNES.length).toBeGreaterThanOrEqual(10);
    expect(new Set(TUNES.map((t) => t.id)).size).toBe(TUNES.length);
    for (const t of TUNES) for (const ph of t.phrases) expect(parseNotes(ph).length, t.id).toBeGreaterThan(0);
    for (const t of LEAD_TUNES) {
      const bl = barLen(t.time), all = parseNotes(t.phrases.join(' '));
      // whole bars from start to end; a pickup is filled out by a hidden rest at the start, and only there
      expect(totalBeats(all) % bl, t.id).toBe(0);
      expect(all.slice(1).some((n) => n.hidden), t.id).toBe(false);
      if (!all[0].hidden) for (const ph of t.phrases) expect(totalBeats(parseNotes(ph)) % bl, `${t.id}: ${ph}`).toBe(0);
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
  it('phrase by phrase walks through one tune, moves on only when a phrase is answered, and remembers its place', () => {
    store.resetAll();
    const ask = (seed: number) => EX.E11.gen(exParams('E11', { level: 3, part: 'next' }), mulberry(seed));
    // candidates that are never asked do not move it on
    const a = ask(100), b = ask(101); expect(a.item.endsWith(':0')).toBe(true); expect(b.item.endsWith(':0')).toBe(true);
    a.answered!(true);
    expect(store.get().profile.earAt).toEqual({ tune: a.item.split(':')[1], i: 0 });
    const c = ask(102); expect(c.item.startsWith('tune:' + a.item.split(':')[1] + ':')).toBe(true); expect(+c.item.split(':')[2]).toBeGreaterThan(0);
    c.answered!(false);
    // a reload: the saved state comes back through migrate, and the next phrase follows on
    const saved = JSON.parse(store.exportJson()); store.resetAll(); expect(store.get().profile.earAt ?? null).toBe(null);
    store.importJson(JSON.stringify(saved));
    const d = ask(103); expect(d.item.split(':')[1]).toBe(a.item.split(':')[1]); expect(+d.item.split(':')[2]).toBeGreaterThan(+c.item.split(':')[2]);
    // other modes do not touch it; an old save with no position starts a tune from its opening
    expect(EX.E11.gen(exParams('E11', { level: 3, part: 'any' }), mulberry(5)).answered).toBeUndefined();
    const old = JSON.parse(store.exportJson()); delete old.profile.earAt; store.importJson(JSON.stringify(old));
    expect(ask(104).item.endsWith(':0')).toBe(true);
    // a position in a tune that no longer exists is ignored
    store.set((s) => { s.profile.earAt = { tune: 'gone', i: 3 }; }); expect(ask(105).item.endsWith(':0')).toBe(true);
    store.resetAll();
  });
  it('level 4 plays the tune in another key', () => {
    let moved = 0;
    for (let seed = 1; seed <= 30; seed++) { const q = EX.E11.gen(exParams('E11', { level: 4 }), mulberry(seed)); if (q.answer.kind === 'steps' && !/C major/.test(q.sub!)) moved++; }
    expect(moved).toBeGreaterThan(20); expect(pc(midi({ l: 0, a: 0, o: 4 }))).toBe(0);
  });
});

describe('minor-key lead sheets', () => {
  const MINOR = LEAD_TUNES.filter(isMinor);
  it('there are real minor tunes, using i, iv, V, III, VI and VII', () => {
    expect(MINOR.map((t) => t.id)).toEqual(expect.arrayContaining(['greensleeves', 'godrest', 'sailor', 'wayfaring']));
    const used = new Set<number>();
    for (const t of MINOR) { const plan = chordPlan(key(t.key), tuneNotes(t), t.time)!; plan.flat().forEach((d) => used.add(d)); expect(planLevel(plan), t.id).toBe(3); }
    expect([...used].sort()).toEqual([0, 2, 3, 4, 5, 6]);
    const Am = key('Am');
    expect(['Am', 'Dm', 'E', 'E7', 'C', 'F', 'G', 'G7'].map((x) => symDegree(Am, x))).toEqual([0, 3, 4, 4, 2, 5, 6, 6]);
    expect(['Bm', 'B', 'Em', 'G#', 'D'].map((x) => symDegree(Am, x))).toEqual([-1, -1, -1, -1, -1]);
    // VII is the major chord on the lowered 7th; V keeps the leading tone
    expect(leadChord(Am, 6)).toMatchObject({ root: { l: 4, a: 0 }, q: 'maj' }); expect(leadChord(Am, 4).q).toBe('maj');
    expect(leadChord(key('C'), 6).q).toBe('dim');
  });
  it('every left-hand pattern plays only the notes of each bar\'s chord, with the leading tone raised on V', () => {
    for (const t of MINOR) for (const kn of [t.key, 'Gm', 'Bm']) for (const st of ACC_STYLES) {
      if (!styleFits(st, t.time)) continue;
      // the plan is read in the tune's own key (symbols are degrees); accompany() names the chords in the new key
      const k = key(kn), mel = transpose(tuneNotes(t), t.key, kn), plan = chordPlan(key(t.key), tuneNotes(t), t.time)!, p = accompany(k, mel, plan, t.time, 66, st);
      const bl = barLen(t.time); let at = 0;
      for (const n of p.staves[1].notes) {
        const b = Math.floor(at / bl + 1e-6), degs = plan[b], d = degs.length > 1 && at - b * bl >= bl / 2 - 1e-6 ? degs[1] : degs[0];
        at += n.d; if (n.rest) continue;
        const c = leadChord(k, d, d === 4), ok = new Set(chordTones(c.root, c.q).map((x) => pc(midi(x))));
        for (const x of n.p) expect(ok.has(pc(midi(x))), `${t.id} in ${kn}, ${st}, bar ${b}`).toBe(true);
      }
      // a pickup: the left hand waits for the first full bar
      if (mel[0].hidden) { expect(p.staves[1].notes[0]).toMatchObject({ rest: true, hidden: true, d: bl }); expect(p.staves[0].notes[0].hidden).toBe(true); }
      expect(totalBeats(p.staves[1].notes)).toBeCloseTo(totalBeats(p.staves[0].notes), 6);
      // the symbols name the minor key's chords: Am, not A; E7 on V when the hand plays the 7th
      const syms = p.staves[0].notes.map((n) => n.sym).filter(Boolean) as string[];
      expect(syms[0], `${t.id} ${kn}`).toMatch(/^[A-G][#b]?m$/);
    }
    const g = accompany(key('Am'), tuneNotes(MINOR[0]), chordPlan(key('Am'), tuneNotes(MINOR[0]), MINOR[0].time)!, MINOR[0].time, 66, 'close');
    expect(new Set(g.staves[0].notes.map((n) => n.sym).filter(Boolean))).toEqual(new Set(['Am', 'C', 'G', 'E7']));
  });
  it('transposes minor tunes with the right spelling', () => {
    const name = (n: { p: { l: number; a: number; o: number }[] }) => 'CDEFGAB'[n.p[0].l] + (n.p[0].a > 0 ? '#' : n.p[0].a < 0 ? 'b' : '');
    const gs = parseNotes('A4 G#4 F#4 E4');
    expect(transpose(gs, 'Am', 'Dm').map(name)).toEqual(['D', 'C#', 'B', 'A']);
    expect(transpose(gs, 'Am', 'Em').map(name)).toEqual(['E', 'D#', 'C#', 'B']);
    expect(transpose(gs, 'Am', 'Gm').map(name)).toEqual(['G', 'F#', 'E', 'D']);
    expect(transpose(gs, 'Am', 'Cm').map(name)).toEqual(['C', 'B', 'A', 'G']);
    // the C# of Drunken Sailor (a Dorian 6th) stays a raised note in any minor key
    const ds = parseNotes('B4 C#5 D5 E5'); expect(transpose(ds, 'Em', 'Dm').map(name)).toEqual(['A', 'B', 'C', 'D']);
  });
  it('R10 plays minor tunes in minor keys from level 3, never at levels 1 and 2', () => {
    let minor = 0;
    for (let lv = 1; lv <= 5; lv++) for (let seed = 1; seed <= 80; seed++) {
      const q = EX.R10.gen(exParams('R10', { level: lv, source: 'tune' }), mulberry(seed * 7 + lv));
      if (q.answer.kind !== 'perform') throw new Error('not perform');
      const full = q.answer.expect ?? q.answer.passage, title = (q.sub ?? '').split(' · ')[0], tn = TUNES.find((t) => t.title === title)!;
      expect(tn, q.sub).toBeTruthy();
      expect(/m$/.test(full.key), `${tn.id} in ${full.key}`).toBe(isMinor(tn));
      if (isMinor(tn)) { minor++; expect(lv).toBeGreaterThanOrEqual(3); }
      expect(totalBeats(full.staves[1].notes)).toBeCloseTo(totalBeats(full.staves[0].notes), 6);
    }
    expect(minor).toBeGreaterThan(20);
  });
});

describe('tunes by ear: pickups and rhythm', () => {
  it('a phrase that starts part way through a bar is shown where it sits', () => {
    const ph = earPhrases(TUNES), gs = ph.filter((x) => x.tune.id === 'greensleeves');
    expect(gs.map((x) => [x.i, x.at])).toEqual([[0, 2], [1, 0], [3, 0]]);        // phrase 3 has the notes of phrase 1, so it is left out
    expect(ph.find((x) => x.tune.id === 'mary')!.at).toBe(0);
    for (let seed = 1; seed <= 200; seed++) {
      const q = EX.E11.gen(exParams('E11', { level: 3, part: 'any' }), mulberry(seed));
      const notes = q.reveal!.passage.staves[0].notes, x = ph.find((e) => q.item === `tune:${e.tune.id}:${e.i}`)!;
      if (x.at) expect(notes[0]).toMatchObject({ hidden: true, d: x.at }); else expect(notes[0].hidden).toBeFalsy();
      if (q.answer.kind === 'steps') expect(onsets(q.reveal!.passage).map((o) => o.midis[0])).toEqual(q.answer.steps.map((s) => s[0]));
    }
  });
  it('rhythm is off at levels 1 and 2 and shown from level 3 by default; it can be turned on or off', () => {
    const rh = (o: Record<string, any>) => { const q = EX.E11.gen(exParams('E11', o), mulberry(9)); return q.answer.kind === 'steps' ? q.answer.rhythm : undefined; };
    expect(rh({ level: 1 })).toBeUndefined(); expect(rh({ level: 2 })).toBeUndefined();
    expect(rh({ level: 3 })?.mode).toBe('show'); expect(rh({ level: 4 })?.mode).toBe('show');
    expect(rh({ level: 1, rhythm: 'on' })?.mode).toBe('need'); expect(rh({ level: 3, rhythm: 'off' })).toBeUndefined();
    const q = EX.E11.gen(exParams('E11', { level: 3, rhythm: 'on' }), mulberry(9));
    if (q.answer.kind !== 'steps' || !q.answer.rhythm) throw new Error('no rhythm');
    expect(q.answer.rhythm.beats.length).toBe(q.answer.steps.length); expect(q.answer.rhythm.beats[0]).toBe(0);
    expect(q.sub).toMatch(/in time/);
  });
  it('grades the rhythm at the player\'s own speed, with the usual timing windows', () => {
    const beats = [0, 1, 2, 2.5, 3, 4, 6];
    const at = (ms: number) => beats.map((b) => 1000 + b * ms);
    expect(gradeByEar(beats, at(600), 600).inTime).toBe(7);
    expect(gradeByEar(beats, at(800), 600).inTime).toBe(7);            // slower than heard is fine
    expect(gradeByEar(beats, at(800), 600).beatMs).toBeCloseTo(800, 0);
    // the right notes in even quarters: the rhythm is wrong
    const even = gradeByEar(beats, beats.map((_, i) => i * 600), 600); expect(even.inTime).toBeLessThan(5);
    // far too slow: the beat is held to twice the one heard, so the notes fall outside their windows
    expect(gradeByEar(beats, at(2000), 600).inTime).toBeLessThan(3);
    const one = gradeByEar(beats, [...at(600).slice(0, 3), 1000 + 2.5 * 600 + 130, ...at(600).slice(4)], 600);
    expect(one.marks[3]).toBe('late'); expect(byEarText(one)).toBe('Rhythm: 6 of 7 notes in time, some notes late');
  });
});

describe('late lessons moved earlier', () => {
  const R10 = LESSONS.find((l) => l.id === 'R.10')!, E9 = LESSONS.find((l) => l.id === 'E.9')!;
  it('R.10 sits at level 6 and E.9 at level 4, still late, each opening the first two levels', () => {
    expect([R10.level, R10.late, R10.unlocks.map((u) => u.preset.level)]).toEqual([6, true, [1, 2]]);
    expect([E9.level, E9.late, E9.unlocks.map((u) => u.preset.level)]).toEqual([4, true, [1, 2]]);
    // the harder levels come with the last lesson of each track
    expect(sched.SKILLS['R.9:2'].preset).toEqual({ level: 3 }); expect(sched.SKILLS['R.9:3'].preset).toEqual({ level: 4 });
    expect(sched.SKILLS['E.8:5'].preset).toEqual({ level: 3, part: 'any' }); expect(sched.SKILLS['E.8:6'].preset).toEqual({ level: 4, part: 'any' });
    for (const [from, to] of Object.entries(store.SKILL_MOVES)) { expect(sched.SKILLS[from]).toBeUndefined(); expect(sched.SKILLS[to]).toBeTruthy(); }
  });
  it('they open with their level, and lock nothing', () => {
    store.resetAll();
    const before = (l: typeof R10) => LESSONS.filter((x) => x.track === l.track && x.level < l.level && !x.late).map((x) => x.id);
    sched.skipLessons(before(R10).filter((id) => id !== 'R.7'));
    expect(sched.lessonStatus(store.get(), R10)).toBe('locked');         // waits for the lesson before it
    sched.skipLessons(['R.7']);
    expect(sched.lessonStatus(store.get(), R10)).toBe('available');
    // level 7 opens without R.10, and R.8 does not wait for it
    sched.skipLessons([...LESSONS.filter((x) => x.track === 'reading' && x.level === 6 && !x.late).map((x) => x.id), '5.3', '5.1']);
    expect(sched.lessonStatus(store.get(), LESSONS.find((l) => l.id === 'R.8')!)).not.toBe('locked');
    expect(sched.levelUnlocked(store.get(), 'reading', 7)).toBe(true);
    sched.skipLessons(before(E9));
    expect(sched.lessonStatus(store.get(), E9)).toBe('locked');          // waits for E.4, the lesson before it
    sched.skipLessons(['E.4']);
    expect(sched.lessonStatus(store.get(), E9)).toBe('available');
    expect(sched.lessonStatus(store.get(), LESSONS.find((l) => l.id === 'E.5')!)).not.toBe('locked');
    store.resetAll();
  });
  it('someone who passed them keeps them passed, with their skills moved to where those levels now live', () => {
    store.resetAll();
    sched.passLesson('R.9', 4); sched.passLesson('R.10', 5); sched.passLesson('E.8', 4); sched.passLesson('E.9', 3);
    // an old save, from when R.10 and E.9 opened four levels each
    const old = JSON.parse(store.exportJson());
    const card = old.skills['R.10:0'];
    old.skills['R.10:2'] = { ...card, status: 'practiced', recent: [{ c: true, ms: 1, t: 1 }] }; old.skills['R.10:3'] = { ...card, status: 'mastered' };
    old.skills['E.9:2'] = { ...card, status: 'practiced' }; old.skills['E.9:3'] = { ...card, status: 'learning' };
    delete old.skills['R.9:2']; delete old.skills['R.9:3']; delete old.skills['E.8:5']; delete old.skills['E.8:6'];
    old.attempts.push({ t: 1, skill: 'R.10:3', ex: 'R10', ctx: 'drill', c: true, ms: 1, input: 'screen' });
    store.importJson(JSON.stringify(old));
    const s = store.get();
    for (const id of ['R.9', 'R.10', 'E.8', 'E.9']) expect(s.lessons[id].passedAt).toBe(old.lessons[id].passedAt);
    expect(s.lessons['R.10'].best).toBe(5);
    expect(s.skills['R.9:2'].status).toBe('practiced'); expect(s.skills['R.9:2'].recent.length).toBe(1); expect(s.skills['R.9:3'].status).toBe('mastered');
    expect(s.skills['E.8:5'].status).toBe('practiced'); expect(s.skills['E.8:6'].status).toBe('learning');
    expect(s.skills['R.10:2']).toBeUndefined(); expect(s.skills['E.9:3']).toBeUndefined();
    expect(s.attempts[s.attempts.length - 1].skill).toBe('R.9:3');
    expect(sched.lessonStatus(s, LESSONS.find((l) => l.id === 'R.10')!)).toBe('passed');
    // loading again changes nothing
    const again = store.exportJson(); store.importJson(again); expect(store.exportJson()).toBe(again);
    store.resetAll();
  });
  it('a lesson mastered before it gained a skill stays mastered', () => {
    store.resetAll(); sched.passLesson('R.9', 5);
    store.set((s) => { for (const id of ['R.9:2', 'R.9:3']) delete s.skills[id]; for (const id of ['R.9:0', 'R.9:1']) s.skills[id].status = 'mastered'; });
    expect(sched.lessonStatus(store.get(), LESSONS.find((l) => l.id === 'R.9')!)).toBe('mastered');
    store.resetAll();
  });
});
