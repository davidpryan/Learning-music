import './synth-setup';
import { describe, it, expect } from 'vitest';
import { PIECES } from '../src/content/pieces';
import { onsets, totalBeats, barLen, mk } from '../src/passage';
import { barCount, sliceBars, otherHand, duetPart, chordsFor, parseSym, clipEvents, hasPickup } from '../src/playalong';
import { sections, weakest, nextBpm, startBpm, findPiece, choosePiece, recordPass, finishRun, settleLoop, pieceToday, setSectionLen, PiecePlan, bpmRange } from '../src/piece';
import { pieceById, pieceByIdAsync, loadLibrary } from '../src/content/libload';
import { buildSession } from '../src/sched';
import { get, migrate, defaults, resetAll } from '../src/store';

const P = (id: string) => PIECES.find((p) => p.id === id)!;

describe('play-along helpers', () => {
  it('counts and slices bars, keeping timing and pitches', () => {
    const p = P('ode2').passage; expect(barCount(p)).toBe(8);
    const s = sliceBars(p, 2, 3);
    expect(s.staves).toHaveLength(2);
    s.staves.forEach((st) => expect(totalBeats(st.notes)).toBeCloseTo(2 * barLen(p.time)));
    expect(onsets(s)[0].midis).toEqual(onsets(p).filter((o) => o.t >= 8 - 1e-6)[0].midis);
    expect(sliceBars(p, 0, 7)).toBe(p);
  });
  it('every piece slices into its bars with nothing lost', () => {
    for (const pc of PIECES) {
      const n = barCount(pc.passage), all = onsets(pc.passage).length;
      let sum = 0; for (let b = 0; b < n; b++) sum += onsets(sliceBars(pc.passage, b, b)).length;
      expect(sum, pc.id).toBeGreaterThanOrEqual(all);   // a tie across a bar line becomes a fresh note
    }
  });
  it('plays the other hand', () => {
    const p = P('mary2').passage, lh = otherHand(p, 0), rh = otherHand(p, 1);
    expect(lh.every((e) => e.midis.every((m) => m < 60))).toBe(true);
    expect(rh.every((e) => e.midis.every((m) => m >= 60))).toBe(true);
    expect(lh.length + rh.length).toBe(onsets(p).length);
  });
  it('reads chord symbols', () => {
    expect(parseSym('C')).toEqual({ root: 0, tones: [0, 4, 7] });
    expect(parseSym('Am')!.tones).toEqual([9, 0, 4]);
    expect(parseSym('G7')!.tones).toEqual([7, 11, 2, 5]);
    expect(parseSym('D7')!.root).toBe(2);
    expect(parseSym('C/E')!.root).toBe(4);
    expect(parseSym('H')).toBeNull();
  });
  it('finds harmony from symbols, or guesses it from the melody', () => {
    const ls = chordsFor(P('twinkle3').passage);
    expect(ls[0]).toMatchObject({ t: 0, root: 0 }); expect(ls[1].root).toBe(5);
    const g = chordsFor(P('twinkle').passage);
    expect(g).toHaveLength(barCount(P('twinkle').passage));
    expect(g[0].root).toBe(0);   // C C G G | ... is a C chord
    const pick = P('saints').passage; expect(hasPickup(pick)).toBe(true);
    expect(chordsFor(pick)[0].t).toBeGreaterThan(0);   // nothing under the silent lead-in
  });
  it('builds a teacher part in a low range', () => {
    for (const pc of PIECES) for (const kind of ['bass', 'chords'] as const) {
      const d = duetPart(pc.passage, kind);
      expect(d.length, pc.id).toBeGreaterThan(0);
      d.forEach((e) => { expect(e.midis.length).toBeGreaterThan(0); e.midis.forEach((m) => { expect(m).toBeGreaterThanOrEqual(40); expect(m).toBeLessThan(64); }); });
    }
  });
  it('clips events to a section', () => {
    const ev = [{ t: 0, d: 8, midis: [48] }, { t: 8, d: 1, midis: [50] }, { t: 12, d: 1, midis: [52] }];
    expect(clipEvents(ev, 4, 8)).toEqual([{ t: 0, d: 4, midis: [48] }, { t: 4, d: 1, midis: [50] }]);
  });
  it('a one-staff passage has no other hand', () => { expect(otherHand(mk('C4 D4 E4 F4'), 0)).toEqual([]); });
});

describe('your piece', () => {
  it('splits a piece into sections, a pickup joining the first', () => {
    const ode = P('ode'), s4 = sections(ode, 4), s2 = sections(ode, 2);
    expect(s4.map((s) => [s.from, s.to])).toEqual([[0, 3], [4, 7]]);
    expect(s4[1].label).toBe('bars 5–8'); expect(s2).toHaveLength(4);
    const am = P('saints'), sa = sections(am, 4);
    expect(sa[0].from).toBe(0); expect(sa[0].label).toBe('bars 1–4');
    for (const pc of PIECES) for (const len of [2, 4]) {
      const ss = sections(pc, len), n = barCount(pc.passage);
      expect(ss[0].from).toBe(0); expect(ss[ss.length - 1].to).toBe(n - 1);
      ss.forEach((s, i) => { if (i) expect(s.from).toBe(ss[i - 1].to + 1); });
    }
  });
  it('suggests the first unplayed, then the weakest section, then none', () => {
    const secs = sections(P('ode'), 2), plan: PiecePlan = { id: 'ode', len: 2, bpm: 72, secs: {} };
    expect(weakest(plan, secs)!.i).toBe(0);
    plan.secs = { 0: [0.9], 1: [0.5], 2: [0.95], 3: [0.7] }; expect(weakest(plan, secs)!.i).toBe(1);
    plan.secs = { 0: [1], 1: [0.95], 2: [0.95], 3: [0.92] }; expect(weakest(plan, secs)).toBeNull();
  });
  it('nudges the tempo within limits', () => {
    const ode = P('ode');
    expect(startBpm(ode)).toBeLessThan(ode.passage.tempo);
    expect(nextBpm(72, 0.95, ode)).toBe(76); expect(nextBpm(72, 0.4, ode)).toBe(68); expect(nextBpm(72, 0.75, ode)).toBe(72);
    expect(nextBpm(115, 1, ode)).toBeLessThanOrEqual(Math.round(ode.passage.tempo * 1.2));
    expect(nextBpm(39, 0, ode)).toBeGreaterThanOrEqual(30);
  });
  it('looks pieces up by id', () => { expect(findPiece('ode')!.title).toBe('Ode to Joy'); expect(findPiece('nope')).toBeUndefined(); expect(findPiece(undefined)).toBeUndefined(); });
  it('stores the plan, adds one session item only once chosen, and never touches skills', () => {
    resetAll();
    const before = buildSession(get());
    expect(before.some((i) => i.kind === 'piece')).toBe(false);
    expect(pieceToday(get())).toBeNull();
    choosePiece('ode');
    const p = get().profile.piece!; expect(p.id).toBe('ode'); expect(p.bpm).toBe(startBpm(P('ode')));
    const after = buildSession(get());
    expect(after.filter((i) => i.kind === 'piece')).toHaveLength(1);
    expect(after.filter((i) => i.kind !== 'piece')).toEqual(before);
    const skills = JSON.stringify(get().skills), attempts = get().attempts.length;
    recordPass(0, 0.95); recordPass(0, 0.97);
    const b0 = p.bpm;
    expect(finishRun([0.95, 0.97], b0)).toBe(b0 + 4);
    expect(finishRun([0.95, 0.97], 40)).toBe(b0 + 4);   // a run slowed by hand leaves the tempo alone
    expect(JSON.stringify(get().skills)).toBe(skills); expect(get().attempts.length).toBe(attempts);
    expect(pieceToday(get())!.sec.i).toBe(1);
    setSectionLen(2); expect(get().profile.piece!.secs).toEqual({});
    // music mode only
    get().profile.mode = 'synth'; expect(buildSession(get()).some((i) => i.kind === 'piece')).toBe(false); get().profile.mode = 'music';
    resetAll();
  });
  it('old saves load without a piece, and a saved piece survives migrate', () => {
    const old = defaults() as any; delete old.profile.piece;
    expect(migrate(JSON.parse(JSON.stringify(old))).profile.piece).toBeUndefined();
    old.profile.piece = { id: 'ode', len: 4, bpm: 70, secs: { 0: [0.8] } };
    expect(migrate(JSON.parse(JSON.stringify(old))).profile.piece).toEqual(old.profile.piece);
    // an id no library knows is ignored, not an error
    const s = migrate({ ...JSON.parse(JSON.stringify(old)), profile: { ...old.profile, piece: { id: 'gone', len: 4, bpm: 70, secs: {} } } });
    expect(pieceToday(s)).toBeNull();
  });
});

describe('loop tempo and the lazy library', () => {
  it('a loop moves the working tempo to where its passes took it, unless it began off the working tempo', () => {
    resetAll(); choosePiece('ode'); const b0 = get().profile.piece!.bpm, ode = findPiece('ode')!;
    // three good passes, each nudging the tempo up one step
    let t = b0; for (const acc of [0.95, 0.96, 0.97]) t = nextBpm(t, acc, ode);
    expect(t).toBe(b0 + 12);
    expect(settleLoop(b0, t)).toBe(b0 + 12); expect(get().profile.piece!.bpm).toBe(b0 + 12);
    expect(settleLoop(40, 200)).toBe(b0 + 12);                         // a loop begun at another tempo leaves it alone
    expect(settleLoop(b0 + 12, 999)).toBe(bpmRange(ode)[1]);            // never past the top of the range
    resetAll();
  });
  it('library pieces are found by id once the library has loaded', async () => {
    expect(await pieceByIdAsync('nope')).toBeUndefined();
    const lib = await loadLibrary(); const id = lib.LIBRARY[lib.LIBRARY.length - 1].id;
    expect(pieceById(id)?.id).toBe(id); expect((await pieceByIdAsync(id))?.id).toBe(id);
  });
});
