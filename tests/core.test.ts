import './synth-setup';
import { describe, it, expect } from 'vitest';
import { P, midi, intervalName, scale, pname, chordTones, key, rnMap, diatonic, keyScale, mulberry, addInterval, allKeys } from '../src/music';
import { parseNotes, totalBeats, barLen, measures, onsets, mk } from '../src/passage';
import { genPhrase, genRhythm, LEVELS } from '../src/gen';
import { gradeRhythm, gradePerform, matchStep, tolMs } from '../src/grade';
import { detectPitch } from '../src/input';
import { PIECES } from '../src/content/pieces';
import { LESSONS } from '../src/content';
import { EX, exParams } from '../src/exercises';
import { SKILLS } from '../src/sched';

const names = (ps: { l: number; a: number; o: number }[]) => ps.map((p) => pname(p)).join(' ');

describe('music theory', () => {
  it('names intervals', () => {
    expect(intervalName(P('C4'), P('E4'))).toBe('M3');
    expect(intervalName(P('C4'), P('Eb4'))).toBe('m3');
    expect(intervalName(P('C4'), P('F#4'))).toBe('A4');
    expect(intervalName(P('C4'), P('Gb4'))).toBe('d5');
    expect(intervalName(P('D4'), P('C5'))).toBe('m7');
    expect(intervalName(P('C4'), P('D5'))).toBe('M9');
    expect(intervalName(P('E4'), P('C4'))).toBe('M3');
  });
  it('spells scales', () => {
    expect(names(scale(P('G4'), 'major'))).toBe('G A B C D E F#');
    expect(names(scale(P('F4'), 'major'))).toBe('F G A Bb C D E');
    expect(names(scale(P('Eb4'), 'major'))).toBe('Eb F G Ab Bb C D');
    expect(names(scale(P('A4'), 'harmonic'))).toBe('A B C D E F G#');
    expect(names(scale(P('F#4'), 'major'))).toBe('F# G# A# B C# D# E#');
    expect(names(scale(P('D4'), 'dorian'))).toBe('D E F G A B C');
  });
  it('spells chords and inversions', () => {
    expect(names(chordTones(P('C4'), 'maj'))).toBe('C E G');
    expect(names(chordTones(P('B3'), 'dim7'))).toBe('B D F Ab');
    expect(names(chordTones(P('C4'), 'maj', 1))).toBe('E G C');
    expect(chordTones(P('C4'), 'maj', 2).map(midi)).toEqual([67, 72, 76]);
  });
  it('builds Roman numerals', () => {
    const c = rnMap(key('C'));
    expect(pname(c['V'].root)).toBe('G'); expect(c['vii°'].q).toBe('dim'); expect(pname(c['V7/V'].root)).toBe('D'); expect(pname(c['♭VI'].root)).toBe('Ab');
    const a = rnMap(key('Am'));
    expect(pname(a['V'].root)).toBe('E'); expect(a['V'].q).toBe('maj'); expect(pname(a['vii°'].root)).toBe('G#'); expect(a['i'].q).toBe('min');
    expect(names(keyScale(key('Bb')))).toBe('Bb C D Eb F G A');
    expect(diatonic(key('G'), 4, true).rn).toBe('V7');
    expect(allKeys(false, 2, 'sharps')).toEqual(['C', 'G', 'D']);
    expect(pname(addInterval(P('C4'), -2, -4))).toBe('Ab');
  });
});

describe('passages and pieces', () => {
  it('parses the text notation', () => {
    const n = parseNotes('C4 D4/2 r/1 [C4 E4 G4]/2 E4/1.5~ E4/0.5:Am');
    expect(n.length).toBe(6); expect(totalBeats(n)).toBe(8); expect(n[2].rest).toBe(true); expect(n[3].p.length).toBe(3); expect(n[4].tie).toBe(true); expect(n[5].sym).toBe('Am');
    expect(onsets(mk('E4/1.5~ E4/0.5 F4')).length).toBe(2);
  });
  it('every piece fills whole bars and its staves agree', () => {
    for (const pc of PIECES) {
      const len = barLen(pc.passage.time), tot = pc.passage.staves.map((s) => totalBeats(s.notes));
      expect(tot[0] % len, pc.id + ' incomplete bars').toBeCloseTo(0, 6);
      if (tot[1] !== undefined) expect(tot[1], pc.id + ' hands differ').toBeCloseTo(tot[0], 6);
      for (const st of pc.passage.staves) for (const m of measures(st.notes, len)) expect(m.reduce((a, x) => a + x.n.d, 0), pc.id + ' bar overflow').toBeCloseTo(len, 6);
    }
    expect(PIECES.length).toBeGreaterThanOrEqual(40);
  });
});

describe('phrase generator (property tests)', () => {
  for (const level of [1, 2, 3, 4, 5, 6, 7, 8]) {
    it(`level ${level}: bars are full, range and level rules hold over 10,000 seeds`, () => {
      for (let seed = 1; seed <= 10000; seed++) {
        const p = genPhrase(level, mulberry(seed)), len = barLen(p.time), L = LEVELS[level];
        expect(L.keys).toContain(p.key);
        for (const st of p.staves) {
          // a pickup: the hidden lead-in fills the first bar, and the last bar is short by the pickup's length
          const s0 = p.staves[0].notes[0], lead = s0?.hidden ? len - s0.d : 0, ms = measures(st.notes, len);
          ms.forEach((m, i) => { const sum = m.reduce((a, x) => a + x.n.d, 0), want = i === ms.length - 1 && lead ? len - lead : len; if (Math.abs(sum - want) > 1e-6) throw new Error(`seed ${seed}: bar ${i} sums to ${sum}`); });
          for (const n of st.notes) for (const x of n.p) if (Math.abs(x.a) > 2) throw new Error(`seed ${seed}: bad accidental`);
        }
        if (level === 1) for (const n of p.staves[0].notes) for (const x of n.p) { const m = midi(x); if (m < 60 || m > 67) throw new Error(`seed ${seed}: out of range ${m}`); }
        if (level <= 2) for (const st of p.staves) for (const n of st.notes) if (![1, 2, 3, 4].includes(n.d)) throw new Error(`seed ${seed}: value ${n.d} too advanced`);
        if (level >= 6 && level <= 7 && p.staves.length !== 2) throw new Error('expected two staves');
        const mel = p.staves[0].notes.filter((n) => !n.rest);
        if (level !== 3 && level !== 5) { const last = mel[mel.length - 1].p[0], t = key(p.key).tonic; if (last.l !== t.l) throw new Error(`seed ${seed}: does not end on the tonic`); }
      }
    });
  }
  it('rhythms fill their bars', () => {
    for (let seed = 1; seed < 3000; seed++) for (const time of [[4, 4], [3, 4], [6, 8]] as [number, number][]) {
      const n = genRhythm(6, mulberry(seed), 4, time); expect(totalBeats(n)).toBeCloseTo(4 * barLen(time), 6);
    }
  });
});

describe('graders', () => {
  it('matches steps', () => {
    expect(matchStep([60], [60], false)).toBe(true); expect(matchStep([60], [72], false)).toBe(false); expect(matchStep([60], [72], true)).toBe(true);
    expect(matchStep([60, 64, 67], [48, 76, 67], true)).toBe(true); expect(matchStep([64, 67, 72], [60, 64, 67], true, true)).toBe(false); expect(matchStep([64, 67, 72], [52, 67, 72], true, true)).toBe(true);
  });
  it('grades rhythm', () => {
    const tol = tolMs(1000); expect(tol).toBe(150);
    const r = gradeRhythm([0, 1000, 2000, 3000], [10, 1040, 2300, 2990], tol);
    expect(r.marks).toEqual(['ok', 'ok', 'late', 'ok']); expect(r.pct).toBe(0.75);
    expect(gradeRhythm([0, 1000], [0], tol).marks[1]).toBe('miss');
    expect(tolMs(200)).toBe(60);
  });
  it('grades a performance, pitch and rhythm separately', () => {
    const exp = [0, 500, 1000, 1500].map((t, i) => ({ t, midi: 60 + i, id: String(i) }));
    const perfect = gradePerform(exp, exp.map((e) => ({ t: e.t + 20, midi: e.midi })), 75, 500);
    expect(perfect.pitchPct).toBe(1); expect(perfect.rhythmPct).toBe(1);
    const wrong = gradePerform(exp, [{ t: 0, midi: 60 }, { t: 500, midi: 70 }, { t: 1000, midi: 62 }, { t: 1500, midi: 63 }], 75, 500);
    expect(wrong.marks['1']).toBe('wrong'); expect(wrong.pitchPct).toBe(0.75); expect(wrong.rhythmPct).toBe(1);
    const late = gradePerform(exp, [{ t: 0, midi: 60 }, { t: 680, midi: 61 }, { t: 1000, midi: 62 }, { t: 1500, midi: 63 }], 75, 500);
    expect(late.marks['1']).toBe('late'); expect(late.pitchPct).toBe(1); expect(late.rhythmPct).toBe(0.75);
  });
});

describe('pitch detector', () => {
  it('finds sung and played pitches within 10 cents on at least 95% of fixtures', () => {
    const sr = 48000; let ok = 0, n = 0;
    for (let m = 40; m <= 84; m++) for (const shape of [0, 1, 2]) {
      const f = 440 * 2 ** ((m - 69) / 12), buf = new Float32Array(2048);
      for (let i = 0; i < buf.length; i++) { const t = i / sr; buf[i] = 0.5 * Math.sin(2 * Math.PI * f * t) + (shape >= 1 ? 0.3 * Math.sin(2 * Math.PI * 2 * f * t + 0.5) : 0) + (shape === 2 ? 0.2 * Math.sin(2 * Math.PI * 3 * f * t + 1) + 0.02 * Math.sin(i * 12.9898) : 0); }
      const hz = detectPitch(buf, sr); n++;
      if (hz && Math.abs(1200 * Math.log2(hz / f)) < 10) ok++;
    }
    expect(ok / n).toBeGreaterThanOrEqual(0.95);
  });
});

describe('content', () => {
  it('has 92 music lessons, 103 synth lessons, and every exercise reference is valid', () => {
    expect(LESSONS.filter((l) => l.track !== 'synth').length).toBe(92);
    expect(LESSONS.filter((l) => l.track === 'rhythm').length).toBe(14);
    expect(LESSONS.filter((l) => l.track === 'synth').length).toBe(103);
    expect(LESSONS.filter((l) => l.track === 'theory').length).toBe(59);
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(195);
    for (const l of LESSONS) {
      for (const st of l.steps) { expect(st.t.split(/\s+/).length, l.id + ' step too long').toBeLessThanOrEqual(60); if (st.try) expect(EX[st.try.ex], l.id).toBeTruthy(); if (st.fig && 'staff' in st.fig) parseNotes(st.fig.staff); }
      for (const n of l.needs ?? []) expect(LESSONS.find((x) => x.id === n), l.id + ' needs ' + n).toBeTruthy();
    }
    expect(Object.keys(EX).length).toBe(49);
  });
  it('every skill preset generates valid questions', () => {
    const all = [...Object.values(SKILLS).map((k) => ({ ex: k.ex, preset: k.preset, id: k.id })), ...LESSONS.flatMap((l) => [...(l.quiz ?? []), ...l.steps.filter((s) => s.try).map((s) => s.try!)].map((q) => ({ ...q, id: l.id })))];
    for (const k of all) for (let seed = 1; seed <= 40; seed++) {
      const q = EX[k.ex].gen(exParams(k.ex, k.preset), mulberry(seed * 7919));
      expect(q.prompt.length, k.id).toBeGreaterThan(3);
      if (q.answer.kind === 'slots') for (const s of q.answer.slots) expect(s.choices, `${k.id} ${k.ex}: "${s.value}" not among choices`).toContain(s.value);
      if (q.answer.kind === 'steps') { expect(q.answer.steps.length).toBeGreaterThan(0); for (const st of q.answer.steps) { expect(st.length).toBeGreaterThan(0); st.forEach((m) => expect(Number.isFinite(m)).toBe(true)); } for (const s of q.answer.alt ?? []) expect(s.choices, k.id).toContain(s.value); }
      if (q.answer.kind === 'perform') expect(onsets(q.answer.expect ?? q.answer.passage).length).toBeGreaterThan(0);
    }
  });
  it('every exercise works with its defaults', () => {
    for (const id of Object.keys(EX)) for (let seed = 1; seed <= 100; seed++) EX[id].gen(exParams(id), mulberry(seed));
  });
});

describe('saved progress survives updates', () => {
  it('keeps lessons, skills, XP and streak from an older save and fills in newer settings', async () => {
    const store = await import('../src/store');
    const full = JSON.parse(store.exportJson());
    const old = JSON.parse(JSON.stringify(full));
    const body = old.state ?? old;
    body.lessons = { ...(body.lessons ?? {}), 'saved-lesson': { done: true, score: 0.9 } };
    body.profile.xp = 4321;
    delete body.dailyLog; delete body.profile.settings.bigKeys; delete body.profile.settings.sfx;
    store.importJson(JSON.stringify(old));
    const s = store.get() as any;
    expect(s.lessons['saved-lesson']).toBeTruthy();
    expect(s.profile.xp).toBe(4321);
    expect(s.dailyLog).toBeDefined();
    expect(s.profile.settings.bigKeys).toBeDefined();
    expect(s.profile.settings.sfx).toBeDefined();
    expect(store.SCHEMA).toBe(1);
  });
});

describe('games are suggested only for learned skills', () => {
  it('nothing is suggested to a beginner, and games open as lessons are passed, without touching saved progress', async () => {
    const store = await import('../src/store'); const sched = await import('../src/sched'); const { LESSONS } = await import('../src/content');
    const games = await import('../src/games/games');
    store.resetAll();
    const ids = Object.keys(sched.GAME_NEEDS);
    expect(ids.filter((g) => sched.gameReady(store.get(), g))).toEqual([]);
    expect(games.dailyChallenge()).toBeNull();
    expect(sched.buildSession(store.get()).some((x: any) => x.kind === 'game')).toBe(false);
    for (const g of ids) expect(sched.gameOpensWith(g)).toBeTruthy();
    // pass the lesson that opens Staff Runner: only games it covers become ready
    const l = sched.gameOpensWith('runner')!;
    store.set((s: any) => { s.lessons[l.id] = { passedAt: Date.now(), score: 1 }; s.stars['rush:0:0'] = 3; s.profile.xp = 777; });
    const s = store.get();
    expect(sched.gameReady(s, 'runner')).toBe(true);
    const have = sched.learnedEx(s);
    for (const g of ids) if (g !== 'boss') expect(sched.gameReady(s, g)).toBe(sched.GAME_NEEDS[g].some((m: string[]) => m.every((e) => have.has(e))));
    const dc = games.dailyChallenge(); expect(dc && sched.gameReady(s, dc.id)).toBe(true);
    expect(s.stars['rush:0:0']).toBe(3); expect(s.profile.xp).toBe(777);
    // with everything passed, every game and every mode is ready
    store.set((st: any) => { for (const x of LESSONS) st.lessons[x.id] = { passedAt: Date.now(), score: 1 }; });
    for (const g of ids) expect(sched.gameModes(store.get(), g).every(Boolean)).toBe(true);
    store.resetAll();
  });
});

describe('flash cards', () => {
  it('decks are well formed, and card progress is saved alongside existing progress', async () => {
    const ref = await import('../src/screens/Reference'); const store = await import('../src/store');
    expect(ref.DECKS.length).toBeGreaterThanOrEqual(8);
    for (const d of ref.DECKS) { expect(d.cards.length).toBeGreaterThan(6); expect(new Set(d.cards.map((c: any) => c.id)).size).toBe(d.cards.length); for (const c of d.cards) expect(c.back.text).toBeTruthy(); }
    // a save from before flash cards existed loads with an empty card record and everything else intact
    store.resetAll(); const old = JSON.parse(store.exportJson()); delete old.cards; old.profile.xp = 99; old.lessons['T.1'] = { passedAt: 1, best: 1 };
    store.importJson(JSON.stringify(old));
    expect(store.get().cards).toEqual({}); expect(store.get().profile.xp).toBe(99); expect(store.get().lessons['T.1']).toBeTruthy();
    store.set((s: any) => { s.cards['keys:60'] = 2; });
    expect(ref.deckKnown(JSON.parse(store.exportJson()), ref.DECKS.find((d: any) => d.id === 'keys')!)).toBe(1);
    store.resetAll();
  });
});

describe('skip ahead', () => {
  it('opens the chosen level, gives no XP, and leaves existing progress alone', async () => {
    const store = await import('../src/store'); const sched = await import('../src/sched'); const { LESSONS } = await import('../src/content');
    store.resetAll();
    const first = LESSONS.find((l: any) => l.track === 'theory')!;
    sched.passLesson(first.id, 5); const xp = store.get().profile.xp, at = store.get().lessons[first.id].passedAt;
    store.set((s: any) => { s.stars['rush:0:0'] = 2; s.cards['keys:60'] = 3; });
    const n = sched.skipList(store.get(), 'theory', 3).length; expect(n).toBeGreaterThan(3);
    sched.skipAhead('theory', 3);
    const s = store.get();
    expect(s.profile.xp).toBe(xp); expect(s.lessons[first.id].passedAt).toBe(at); expect(s.lessons[first.id].best).toBe(5);
    expect(s.stars['rush:0:0']).toBe(2); expect(s.cards['keys:60']).toBe(3);
    for (const l of LESSONS.filter((x: any) => x.track === 'theory' && x.level < 3)) expect(s.lessons[l.id]?.passedAt).toBeTruthy();
    const l3 = LESSONS.find((x: any) => x.track === 'theory' && x.level === 3)!;
    expect(sched.lessonStatus(s, l3)).toBe('available');
    expect(LESSONS.filter((x: any) => x.track === 'theory' && x.level >= 3).every((x: any) => !s.lessons[x.id]?.passedAt)).toBe(true);
    expect(LESSONS.filter((x: any) => x.track !== 'theory').every((x: any) => !s.lessons[x.id]?.passedAt)).toBe(true);
    // a wrong answer on a skipped skill must not lock the level again
    const k = LESSONS.filter((x: any) => x.track === 'theory' && x.level === 2).flatMap((x: any) => sched.skillsOf(x.id))[0];
    sched.record({ skillId: k.id, ex: k.ex, ctx: 'drill', correct: false, ms: 2000, input: 'screen' });
    expect(sched.lessonStatus(store.get(), l3)).toBe('available');
    expect(sched.skipList(store.get(), 'theory', 3).length).toBe(0);
    store.resetAll();
  });
});

describe('backup reminder and flash-card schedule', () => {
  it('reminds only when there is progress and no recent backup, and old saves load', async () => {
    const store = await import('../src/store'); const bk = await import('../src/backup'); const ref = await import('../src/screens/Reference');
    store.resetAll(); const now = Date.now(), DAY = 86400000;
    expect(bk.backupDue(store.get(), now)).toBe(false);                       // nothing to lose yet
    store.set((s: any) => { s.profile.xp = 500; });
    expect(bk.backupDue(store.get(), now)).toBe(true);                        // never backed up
    store.set((s: any) => { s.counters.lastBackup = now - 3 * DAY; });
    expect(bk.backupDue(store.get(), now)).toBe(false);
    expect(bk.backupDue(store.get(), now + 20 * DAY)).toBe(true);
    bk.snoozeBackup(3); expect(bk.backupDue(store.get(), Date.now() + 15 * DAY - 13 * DAY)).toBe(false);
    // flash cards: a card studied before the schedule existed (no due date) is due now; a fresh deck is not
    store.set((s: any) => { s.cards['keys:60'] = 2; delete s.cardDue; });
    const old = JSON.parse(store.exportJson()); store.importJson(JSON.stringify(old));
    expect(store.get().cardDue).toEqual({}); expect(ref.cardsDue(store.get())).toBe(1); expect(store.get().profile.xp).toBe(500);
    store.set((s: any) => { s.cardDue['keys:60'] = Date.now() + ref.CARD_GAPS[3] * DAY; });
    expect(ref.cardsDue(store.get())).toBe(0); expect(ref.cardsDue(store.get(), Date.now() + 8 * DAY)).toBe(1);
    expect(ref.CARD_GAPS.every((g: number, i: number) => i === 0 || g > ref.CARD_GAPS[i - 1])).toBe(true);
    store.resetAll();
  });
});

describe('skip a section or a lesson', () => {
  it('marks just those lessons, opens what follows, gives no XP and keeps other progress', async () => {
    const store = await import('../src/store'); const sched = await import('../src/sched'); const { LESSONS } = await import('../src/content');
    store.resetAll(); store.set((s: any) => { s.stars['rush:0:0'] = 1; });
    const th = LESSONS.filter((l: any) => l.track === 'theory'), lv = [...new Set(th.map((l: any) => l.level))] as number[];
    // one lesson
    sched.skipLessons([th[0].id]);
    expect(store.get().lessons[th[0].id].passedAt).toBeTruthy(); expect(sched.lessonStatus(store.get(), th[1])).toBe('available'); expect(store.get().profile.xp).toBe(0);
    // the rest of the first section opens the second
    const n = sched.sectionList(store.get(), 'theory', lv[0]).length; expect(n).toBe(th.filter((l: any) => l.level === lv[0]).length - 1);
    sched.skipLessons(sched.sectionList(store.get(), 'theory', lv[0]).map((l: any) => l.id));
    expect(sched.sectionList(store.get(), 'theory', lv[0]).length).toBe(0);
    expect(sched.lessonStatus(store.get(), th.find((l: any) => l.level === lv[1])!)).toBe('available');
    // a later section skipped out of order is marked, but what follows stays locked until the gap is closed
    sched.skipLessons(sched.sectionList(store.get(), 'theory', lv[3]).map((l: any) => l.id));
    expect(th.filter((l: any) => l.level === lv[3]).every((l: any) => store.get().lessons[l.id]?.passedAt)).toBe(true);
    expect(sched.lessonStatus(store.get(), th.find((l: any) => l.level === lv[4])!)).toBe('locked');
    expect(th.filter((l: any) => l.level === lv[2]).some((l: any) => store.get().lessons[l.id]?.passedAt)).toBe(false);
    // synth units too
    const sy = LESSONS.filter((l: any) => l.track === 'synth'); const u1 = sy[0].level;
    sched.skipLessons(sched.sectionList(store.get(), 'synth', u1).map((l: any) => l.id));
    expect(sched.lessonStatus(store.get(), sy.find((l: any) => l.level !== u1)!)).toBe('available');
    expect(store.get().profile.xp).toBe(0); expect(store.get().stars['rush:0:0']).toBe(1);
    store.resetAll();
  });
});

describe('one review per skill per day', () => {
  it('a drill moves the due date once, a bad last answer does not reset a good day, and one sitting cannot reach Practised', async () => {
    const store = await import('../src/store'); const sched = await import('../src/sched'); const { LESSONS } = await import('../src/content');
    store.resetAll();
    const l = LESSONS.find((x: any) => x.track === 'theory' && sched.skillsOf(x.id).length)!; sched.passLesson(l.id, 1);
    const k = sched.skillsOf(l.id)[0];
    for (let i = 0; i < 12; i++) sched.record({ skillId: k.id, ex: k.ex, ctx: 'drill', correct: true, ms: 1500, input: 'screen' });
    const good = store.get().skills[k.id];
    expect(good.day!.n).toBe(12); expect(good.card.reps).toBe(1);                       // one review, not twelve
    expect(good.status).toBe('learning');                                             // all on one day: not yet Practised
    const dueGood = new Date(good.card.due).getTime();
    sched.record({ skillId: k.id, ex: k.ex, ctx: 'drill', correct: false, ms: 1500, input: 'screen' });
    expect(new Date(store.get().skills[k.id].card.due).getTime()).toBe(dueGood);      // 12 of 13 right is still a good day
    expect(sched.dayRating({ n: 10, again: 5, hard: 0, easy: 0 })).toBe(1);           // Again
    expect(sched.dayRating({ n: 10, again: 3, hard: 0, easy: 0 })).toBe(2);           // Hard
    expect(sched.dayRating({ n: 10, again: 1, hard: 0, easy: 2 })).toBe(3);           // Good
    expect(sched.dayRating({ n: 10, again: 0, hard: 0, easy: 8 })).toBe(4);           // Easy
    // answers spread over two days do reach Practised
    store.set((s: any) => { s.skills[k.id].recent.forEach((r: any, i: number) => { if (i < 6) r.t -= 86400000; }); });
    sched.record({ skillId: k.id, ex: k.ex, ctx: 'drill', correct: true, ms: 1500, input: 'screen' });
    expect(store.get().skills[k.id].status).toBe('practiced');
    // an existing Practised skill from an older save is not demoted by the new rule
    store.set((s: any) => { const x = s.skills[k.id]; x.status = 'practiced'; x.recent.forEach((r: any) => (r.t = Date.now())); delete x.day; });
    sched.record({ skillId: k.id, ex: k.ex, ctx: 'drill', correct: true, ms: 1500, input: 'screen' });
    expect(store.get().skills[k.id].status).toBe('practiced');
    store.resetAll();
  });
});

describe('rhythm timing windows', () => {
  it('at a slow tempo a tap cannot be credited to the neighbouring sixteenth, and labels agree with the grade', async () => {
    const g = await import('../src/grade');
    // 60 bpm: beat 1000 ms, sixteenths 250 ms apart. Beat-based tolerance would be 150 ms.
    const exp = [0, 250, 500, 750], tol = g.tolMs(1000);
    const w = g.windowsFor(exp, tol);
    expect(w.every((x) => x.tol <= 75 && x.win <= 125)).toBe(true);
    // the second sixteenth is skipped: its neighbour's tap must not be pulled onto it (which would cascade)
    const r = g.gradeRhythm(exp, [0, 500, 750], tol);
    expect(r.marks).toEqual(['ok', 'miss', 'ok', 'ok']);
    // quarter notes keep the full beat-based allowance
    expect(g.windowsFor([0, 1000, 2000], tol)[1].tol).toBe(tol);
    // one model: a tap that grades late is never labelled Good
    for (const d of [-200, -90, -40, 0, 40, 90, 200]) { const j = g.judgeOffset(d, 75); expect(j === 'Perfect' || j === 'Good').toBe(Math.abs(d) <= 75); }
    expect(g.timingSummary([-30, -40, -20, -35])!.text).toMatch(/early/);
  });
});

describe('synth matching is judged by ear', () => {
  it('a control you cannot hear does not fail a match; one you can hear still does', async () => {
    const dsp = await import('../src/synth/dsp'); const ex = await import('../src/synth/exercises');
    const base = dsp.mkPatch({ cut: dsp.denorm('cut', 1) });
    // oscillator 2 is silent, so its detune is inaudible
    const silent = dsp.mkPatch({ o2lvl: 0, o2det: dsp.denorm('o2det', 0.2) });
    const a = { target: silent, ctls: ['o2det', 'cut'], tolK: 1, seq: 'hold' };
    const r = ex.gradeMatch(a, { ...silent, o2det: dsp.denorm('o2det', 0.9) });
    expect(r.ok).toBe(true); expect(r.marks.o2det).toBe('right');
    // the cutoff far from the target is heard and fails, with per-control marks
    const t2 = dsp.mkPatch({ cut: dsp.denorm('cut', 0.4) });
    const r2 = ex.gradeMatch({ target: t2, ctls: ['cut', 'res'], tolK: 1, seq: 'hold' }, { ...t2, cut: dsp.denorm('cut', 0.85) });
    expect(r2.ok).toBe(false); expect(r2.worst).toBe('cut'); expect(r2.marks.cut).toBe('off'); expect(r2.marks.res).toBe('right');
    expect(base.cut).toBeGreaterThan(0);
  });
});

describe('pickup bars', () => {
  it('pieces with a pickup start with a hidden lead-in that fills the first bar, and bar arithmetic still holds', async () => {
    const { PIECES } = await import('../src/content/pieces'); const ps = await import('../src/passage');
    const ids = ['saints', 'amazing', 'susanna', 'brahms', 'auld', 'birthday', 'wewish'];
    for (const id of ids) {
      const pc: any = (PIECES as any[]).find((x: any) => x.id === id); const pass = pc.passage ?? pc.p ?? pc;
      const notes = pass.staves[0].notes, bar = ps.barLen(pass.time);
      expect(notes[0].hidden).toBe(true);
      expect(notes.slice(1).some((n: any) => n.hidden)).toBe(false);
      expect(ps.totalBeats(notes) % bar).toBeCloseTo(0, 6);
      expect(ps.describe(pass)).not.toMatch(/^treble staff: rest/);
    }
  });
});

describe('ear feedback goes home to the tonic', () => {
  it('resolutions step to the nearest tonic, and interval and chord questions are asked in a key', async () => {
    const ex = await import('../src/exercises'); const { mulberry } = await import('../src/music');
    const maj = [0, 2, 4, 5, 7, 9, 11];
    expect(ex.resolution(64, 60, maj)).toEqual([64, 62, 60]);          // 3 - 2 - 1
    expect(ex.resolution(67, 60, maj)).toEqual([67, 69, 71, 72]);      // 5 - 6 - 7 - 8
    expect(ex.resolution(60, 60, maj)).toEqual([60]);
    expect(ex.resolution(66, 60, maj)).toEqual([66, 67, 69, 71, 72]);  // #4 to 5, then up
    const r = mulberry(7);
    for (let i = 0; i < 30; i++) {
      const q = ex.EX.E4.gen(ex.exParams('E4'), r); expect(q.sub).toMatch(/after the cadence/); expect(q.explain).toMatch(/degrees/);
      const q5 = ex.EX.E5.gen(ex.exParams('E5'), r); expect(q5.sub).toMatch(/after the cadence/);
    }
    // isolated stays available as the harder tier
    expect(ex.EX.E4.gen(ex.exParams('E4', { context: false }), r).sub).toBeUndefined();
  });
});

describe('phrase generator: positions, fingering and phrase shape', () => {
  it('fingers are 1-5, every phrase starts with a finger, levels 1-4 stay inside one five-finger position', async () => {
    const g = await import('../src/gen'); const { mulberry, midi } = await import('../src/music');
    for (const lv of [1, 2, 4, 5, 6, 7]) for (let seed = 1; seed <= 2000; seed++) {
      const p = g.genPhrase(lv, mulberry(seed)), mel = p.staves[0].notes.filter((n: any) => !n.rest);
      for (const st of p.staves) for (const n of st.notes) for (const f of n.fing ?? []) if (f < 1 || f > 5) throw new Error(`level ${lv} seed ${seed}: finger ${f}`);
      const firstPlayed = p.staves.map((st: any) => st.notes.find((n: any) => !n.rest)).filter(Boolean);
      if (lv !== 5 && !firstPlayed.some((n: any) => n.fing?.length)) throw new Error(`level ${lv} seed ${seed}: no starting finger`);
      if (lv <= 4) { const ms = mel.map((n: any) => midi(n.p[0])); const span = Math.max(...ms) - Math.min(...ms); if (span > 9) throw new Error(`level ${lv} seed ${seed}: span ${span} leaves a five-finger position`); }
    }
  });
  it('8-bar phrases repeat their opening and end the first half away from the tonic', async () => {
    const g = await import('../src/gen'); const { mulberry, key, midi } = await import('../src/music'); const ps = await import('../src/passage');
    let halfOff = 0, n = 0;
    for (let seed = 1; seed <= 500; seed++) {
      const p = g.genPhrase(4, mulberry(seed), { bars: 8, hand: 'rh' }), bars = ps.measures(p.staves[0].notes, ps.barLen(p.time));
      const sig = (b: any[]) => b.map((x) => (x.n.rest ? 'r' : x.n.d)).join(',');
      expect(sig(bars[4])).toBe(sig(bars[0])); expect(sig(bars[5])).toBe(sig(bars[1]));
      const bar4 = bars[3].map((x: any) => x.n).filter((x: any) => !x.rest), last = bar4[bar4.length - 1].p[0];
      n++; if (last.l !== key(p.key).tonic.l) halfOff++;
    }
    expect(halfOff / n).toBeGreaterThan(0.95);
  });
  it('level 5 has no dotted rhythms or 6/8; level 4 uses 2/4 some of the time', async () => {
    const g = await import('../src/gen'); const { mulberry } = await import('../src/music');
    let twoFour = 0;
    for (let seed = 1; seed <= 1500; seed++) {
      const p5 = g.genPhrase(5, mulberry(seed)); expect(p5.time[1]).toBe(4);
      for (const st of p5.staves) for (const n of st.notes) if (!n.hidden && [1.5, 0.75, 0.25].includes(n.d)) throw new Error(`seed ${seed}: dotted or sixteenth at level 5`);
      if (g.genPhrase(4, mulberry(seed)).time[0] === 2) twoFour++;
    }
    expect(twoFour).toBeGreaterThan(200);
  });
});

describe('keeping going', () => {
  it('counts bars kept, the longest gap, and rejoining after losing the place', async () => {
    const g = await import('../src/grade');
    const exp = Array.from({ length: 16 }, (_, i) => ({ t: i * 500, bar: Math.floor(i / 4) }));   // 4 bars of quarters at 120 bpm
    const all = exp.map((e) => e.t + 30);
    expect(g.keptGoing(exp, all, 500)).toMatchObject({ bars: 4, kept: 4, gapBeats: 0 });
    const stalled = all.filter((t) => t < 4000 || t > 6000);   // nothing in bar 3 (beats 8 to 11)
    const r = g.keptGoing(exp, stalled, 500);
    expect(r.kept).toBe(3); expect(r.gapBeats).toBe(4); expect(r.lost).toBe(1); expect(r.rejoined).toBe(1);
    expect(g.keptGoing(exp, [], 500).kept).toBe(0);
  });
});
