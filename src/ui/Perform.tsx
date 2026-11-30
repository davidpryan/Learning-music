import { useShort } from './short';
// Reading and rhythm at tempo: scan, count-in, play with the metronome, then a marked-up result.
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Answer, Question } from '../exercises';
import { Score } from '../notation';
import { barLen, onsets, totalBeats } from '../passage';
import { ac, click, playNote, stopAll, drum } from '../audio';
import { pc } from '../music';
import { onNote, onTap, emitTap, emitNote, onMicOnset, micFrame } from '../input';
import { checkChord, groupOnsets, nearestGroup } from '../chord';
import { gradePerform, gradeRhythm, tolMs, MARK_COLOR, Mark, windowsFor, judgeOffset, timingSummary, keptGoing } from '../grade';
import { CFG } from '../config';
import { tempoFor, reportTempo } from '../sched';
import { useS, InputMode } from '../store';
import { Keyboard } from './Keyboard';
import { MicBar, MidiBar, Icon, playPassage, Sheet } from './common';
import { Along, alongOn, barCount, sliceBars, otherHand, duetPart, clipEvents } from '../playalong';
import type { SeqEv } from '../audio';

/** `along`: play-along options were on (another hand, a teacher part, a loop, or Wait for me), so the result is practice, not a test. */
export interface PerfExtra { pp: number; rp: number; perfect?: number; good?: number; miss?: number; kept?: number; along?: boolean; passes?: number[]; wait?: boolean; tempos?: number[] }
type PA = Extract<Answer, { kind: 'rhythm' | 'perform' }>;
const RANK: Mark[] = ['ok', 'early', 'late', 'wrong', 'miss'];
/** The note (or chord) Wait for me is waiting on. */
const NOW_COLOR = '#D7263D';
/** Play-along choices stay with the passage, so Try again keeps them. */
const kept = new WeakMap<object, Along>();
interface WaitState { steps: { t: number; midis: number[]; ids: string[]; bar: number }[]; i: number; got: number[]; first: boolean; right: number; wrong: number; colors: Record<string, string>; music: SeqEv[] }
/** Per-note marks (staff:index:chord-tone) as one colour per note head, the worst mark winning. */
function marksToColors(marks: Record<string, Mark>): Record<string, string> {
  const worst: Record<string, Mark> = {};
  for (const [id, m] of Object.entries(marks)) { const k = id.split(':').slice(0, 2).join(':'); if (!worst[k] || RANK.indexOf(m) > RANK.indexOf(worst[k])) worst[k] = m; }
  return Object.fromEntries(Object.entries(worst).map(([k, m]) => [k, MARK_COLOR[m]]));
}

/**
 * `alongUI` shows the Play-along button (other hand, teacher part, tempo slider, loop, Wait for me); `along` sets those
 * options to start with. `onPass` hears each graded pass of a loop (accuracy 0 to 1, pass number, tempo of that pass,
 * and whether the tempo is still the app's to set: false once you have changed it by hand during the loop). It may
 * return a tempo for the passes after it (an adaptive nudge), which is ignored once you have changed the tempo by hand.
 * In a loop the tempo can be changed while it plays; a change takes effect when the next pass starts.
 */
export function Performer({ a, q, mode, onFinish, scan = CFG.scanSeconds, tempoOverride, arcade, along, alongUI, onPass, barNo }: { a: PA; q: Question; mode: InputMode; onFinish: (ok: boolean, x: PerfExtra) => void; scan?: number; tempoOverride?: number; arcade?: boolean; along?: Along; alongUI?: boolean; onPass?: (acc: number, k: number, tempo: number, auto: boolean) => number | void; barNo?: (i: number) => number }) {
  const s = useS(), st = s.profile.settings, short = useShort();
  // play-along: only for pitched passages you play on keys, never for pads, chord-only answers or the arcade
  const canAlong = a.kind === 'perform' && !a.pads && !a.expect && !arcade;
  const [opt, setOpt0] = useState<Along>(() => along ?? kept.get(a.passage) ?? {}), [sheet, setSheet] = useState(false);
  const setOpt = (v: Along) => { if (!along) kept.set(a.passage, v); setOpt0(v); };
  const o: Along = canAlong ? opt : {}, alongActive = alongOn(o), full = a.passage, nBars = barCount(full);
  const twoHands = full.staves.length > 1 && full.staves.every((x) => x.clef !== 'percussion');
  const loopFrom = Math.max(0, Math.min(nBars - 1, o.from ?? 0)), loopTo = Math.max(loopFrom, Math.min(nBars - 1, o.to ?? nBars - 1));
  // `loop` picks some bars; they repeat until Stop, except in Wait for me, which plays them once
  const ranged = !!o.loop, looping = ranged && !o.wait, waiting = !!o.wait;
  const passage = ranged ? sliceBars(full, loopFrom, loopTo) : full, expectP = a.kind === 'perform' ? a.expect ?? passage : passage;
  const hand = twoHands ? o.hand : undefined, mine = (staff: number) => hand == null || staff === hand;
  const bn = (i: number) => (barNo ? barNo(i) : i + 1), bName = (i: number) => (bn(i) < 1 ? 'the pickup' : `bar ${bn(i)}`);
  const bLabel = (f: number, t: number) => (f === t ? bName(f) : `bars ${Math.max(1, bn(f))}–${bn(t)}`);
  const alongSummary = [hand === 0 ? 'Right hand' : hand === 1 ? 'Left hand' : '', o.duet ? 'with teacher' : '', waiting ? 'Wait for me' : '', looping ? `loop ${bLabel(loopFrom, loopTo)}` : ranged ? bLabel(loopFrom, loopTo) : ''].filter(Boolean).join(' · ');
  // the beat: a dotted quarter in 6/8 and 12/8, a half note in cut time (2/2), otherwise a quarter
  const unit = passage.time[1] === 8 ? 1.5 : passage.time[1] === 2 ? 2 : 1, bar = barLen(passage.time), clicksPerBar = Math.max(1, Math.round(bar / unit));
  const tKey = a.kind === 'perform' ? a.tempoKey : 'rhythm';
  const startTempo = useMemo(() => tempoOverride || a.tempo || (tKey ? tempoFor(tKey, passage.tempo) : passage.tempo), []);
  const [tempo, setTempo0] = useState(startTempo);
  // the tempo the next loop pass will be put on the clock at (kept in a ref too, as passes are scheduled from timers)
  const tempoRef = useRef(startTempo);
  const setTempo = (v: number) => { tempoRef.current = v; setTempo0(v); };
  const [passTempo, setPassTempo] = useState(startTempo);
  const qMs = 60000 / tempo / unit, total = totalBeats(passage.staves[0].notes);
  // music the app plays with you: the hand you are not playing, and the teacher part
  const extra: SeqEv[] = [...(hand != null ? otherHand(passage, hand) : []), ...(o.duet ? clipEvents(duetPart(full, o.duet), ranged ? loopFrom * bar : 0, total) : [])];
  const qMsRef = useRef(qMs), unitRef = useRef(unit); qMsRef.current = qMs; unitRef.current = unit;
  const listenFirst = a.kind === 'rhythm' && !a.visual && a.listen !== false;
  const [phase, setPhase] = useState<'scan' | 'listen' | 'countin' | 'play' | 'result'>('scan');
  const [left, setLeft] = useState(listenFirst ? 0 : scan);
  const kgRef = useRef<{ bars: number; kept: number } | null>(null);
  // look-ahead training (as the Read Ahead app does): hide the bar being played, so it must already have been read
  const look = a.kind === 'perform' ? (st.lookAhead ?? 0) : 0;
  const [count, setCount] = useState(0), [cursor, setCursor] = useState<number | null>(null), [hit, setHit] = useState(false), [judge, setJudge] = useState('');
  const expRef = useRef<number[]>([]);
  const [stalled, setStalled] = useState(false);
  const [result, setResult] = useState<null | { ok: boolean; pp: number; rp: number; colors: Record<string, string>; text: string; wait?: boolean; passes?: number[] }>(null);
  const [passes, setPasses] = useState<number[]>([]), [waitColors, setWaitColors] = useState<Record<string, string>>({}), [miss, setMiss] = useState(false);
  const R = useRef({ startPerf: 0, events: [] as { t: number; midi: number }[], taps: [] as number[], timers: [] as any[], live: false, lastTap: -1e9, tick: null as any, passes: [] as { pp: number; rp: number; marks: Record<string, Mark>; tempo: number }[], wait: null as null | WaitState, chordDone: new Map<number, Set<number>>(), handTempo: false, loopAt: [] as { start: number; q: number }[] });
  const lat = (src: string) => s.profile.latency[src] ?? 0;
  // Chords by microphone: at each onset, check the notes the score expects (approximate; Keys and MIDI are exact).
  const chordal = a.kind === 'perform' && (expectP.staves.length > 1 || onsets(expectP).some((o) => o.midis.length > 1));
  const chordMic = chordal && mode === 'mic' && !(a.kind === 'perform' && a.pads);
  const chordMicRef = useRef(chordMic); chordMicRef.current = chordMic;
  const modeRef = useRef(mode); modeRef.current = mode;
  const root = useRef<HTMLDivElement>(null);
  // The score lives in its own scrolling box. Following the cursor scrolls that box, never the page,
  // so the keyboard cannot move while you play, whatever the screen size.
  useEffect(() => {
    if (phase !== 'play' || cursor == null) return;
    const box = root.current?.querySelector('.perf-score') as HTMLElement | null, cur = box?.querySelector('.score-cursor'); if (!box || !cur) return;
    const b = box.getBoundingClientRect(), r = cur.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) box.scrollTo({ top: box.scrollTop + r.top - b.top - 8, behavior: st.reducedMotion ? 'auto' : 'smooth' });
  }, [cursor, phase]);

  const clear = () => { R.current.timers.forEach(clearTimeout); R.current.timers = []; if (R.current.tick) clearInterval(R.current.tick); R.current.live = false; };
  useEffect(() => () => { clear(); stopAll(); }, []);
  useEffect(() => {
    if (phase !== 'scan' || listenFirst || left <= 0) return;
    const id = setTimeout(() => { if (left <= 1) begin(); else setLeft(left - 1); }, 1000);
    return () => clearTimeout(id);
  }, [phase, left, tempo]);
  useEffect(() => {
    const u1 = onNote((e) => {
      const r = R.current; if (!r.live || a.kind !== 'perform') return;
      if ((e.source === 'mic' && modeRef.current !== 'mic') || (e.source === 'screen' && modeRef.current !== 'screen')) return;
      if (r.wait) { waitRef.current(e.midi, e.source); return; }
      if (e.source === 'mic' && chordMicRef.current) return; // graded by the chord check below
      r.events.push({ t: e.t - r.startPerf - lat(e.source), midi: a.pads ? (e.midi < 60 ? 48 : 72) : e.midi });
    });
    const u2 = onTap((e) => {
      const r = R.current; if (!r.live || a.kind !== 'rhythm') return;
      if (e.source === 'mic' && modeRef.current !== 'mic') return;
      const t = e.t - r.startPerf - lat(e.source); if (t - r.lastTap < 70) return;
      r.lastTap = t; r.taps.push(t); setHit(true); setTimeout(() => setHit(false), 90);
      const ex = expRef.current, ws = windowsFor(ex, tolMs(qMsRef.current * unitRef.current));
      let k = 0; ex.forEach((x, i) => { if (Math.abs(t - x) < Math.abs(t - ex[k])) k = i; });
      if (ex.length) setJudge(judgeOffset(t - ex[k], ws[k].tol));
    });
    const kd = (e: KeyboardEvent) => {
      if (!R.current.live || e.repeat) return;
      if (a.kind === 'perform' && a.pads) { const k = e.key.toLowerCase(); if ('asdfg'.includes(k)) { e.preventDefault(); emitNote(48, 'screen'); } else if ('hjkl;'.includes(k)) { e.preventDefault(); emitNote(72, 'screen'); } return; }
      if (a.kind !== 'rhythm') return; if (e.key === ' ' || e.key.length === 1) { e.preventDefault(); emitTap('screen'); } };
    window.addEventListener('keydown', kd);
    // chord check: wait until about 150 ms of the chord has been heard (or the next onset), then look at that stretch
    let pend: { at: number; timer: any } | null = null;
    const snap = () => {
      const r = R.current, p = pend; pend = null; if (!p || !r.live || !chordMicRef.current) return;
      clearTimeout(p.timer);
      // from just after the onset was noticed (its time is set a little earlier) up to now
      const fr = micFrame(performance.now() - p.at - 25); if (!fr) return;
      const t = p.at - r.startPerf - lat('mic');
      // in a loop, the place within the pass being played, at that pass's tempo
      let q = qMsRef.current, tIn = t, pass = 0;
      for (const [i, x] of r.loopAt.entries()) if (x && x.start - 0.5 * x.q <= t) { q = x.q; tIn = t - x.start; pass = i; }
      const groups = groupOnsets(onsets(expectP).filter((o) => mine(o.staff)).map((o) => ({ t: o.t * q, midis: o.midis })), 1), k = nearestGroup(groups, tIn); if (k < 0) return;
      const exp = groups[k].midis;
      // notes that may still be ringing: the chord before, and any backing part sounding now
      const ignore = [...(groups[k - 1]?.midis ?? []), ...[...(a.backing ?? []), ...extra].filter((ev) => ev.t * q <= tIn + 50 && (ev.t + ev.d) * q + 300 >= tIn).flatMap((ev) => ev.midis)].filter((m) => !exp.includes(m));
      const res = checkChord(fr.buf, fr.sr, exp, { ignore });
      const ck = pass * 100000 + k, got = r.chordDone.get(ck) ?? new Set<number>(); r.chordDone.set(ck, got);
      [...exp.filter((_, i) => res.present[i]), ...res.extras].forEach((m) => { if (!got.has(m)) { got.add(m); r.events.push({ t, midi: m }); } });
    };
    const u3 = onMicOnset((t) => {
      if (!R.current.live || !chordMicRef.current) return;
      if (pend && t - pend.at < 60) return; // a rolled or uneven chord: one onset
      if (pend) snap();
      pend = { at: t, timer: setTimeout(snap, 150) };
    });
    return () => { u1(); u2(); u3(); if (pend) clearTimeout(pend.timer); window.removeEventListener('keydown', kd); };
  }, []);

  // After the count-in the click can fade (beats 2 and 4, beat 1, every other bar, or none) so the pulse has to come from you.
  // `j` counts clicks from the first beat after the count-in.
  const fadeClick = (j: number) => {
    const beat = j % clicksPerBar, b = Math.floor(j / clicksPerBar);
    switch (a.clicks ?? 'all') { case '24': return clicksPerBar === 4 ? beat % 2 === 1 : beat !== 0; case '1': return beat === 0; case 'gaps': return b % 2 === 0; case 'none': return false; default: return true; }
  };
  async function begin() {
    const c = ac(); stopAll(); clear();
    // The metronome runs on the audio clock. If audio is paused (after a call, a tab switch, a microphone change),
    // wake it first; if it will not wake without a tap, wait for one rather than grading against a frozen clock.
    if (c.state !== 'running') {
      await Promise.race([c.resume().catch(() => {}), new Promise((r) => setTimeout(r, 500))]);
      if ((c.state as string) !== 'running') { setLeft(0); setStalled(true); return; }
    }
    setStalled(false);
    const go = (listen: boolean) => {
      const r = R.current, t0 = c.currentTime + 0.25, clickSec = (qMs * unit) / 1000, nClicks = Math.ceil(total / unit - 1e-6);
      const sounds = (k: number) => k < clicksPerBar || listen || fadeClick(k - clicksPerBar);
      for (let k = 0; k < clicksPerBar + nClicks; k++) { if (sounds(k)) click(t0 + k * clickSec, k % clicksPerBar === 0); if (arcade && !listen) { if (k % 2 === 0) drum(t0 + k * clickSec, 'kick'); drum(t0 + (k + 0.5) * clickSec, 'hat'); } }
      // music to play along with: the other hand, a duet part or a backing
      if (a.backing && !listen) for (const ev of a.backing) for (const m of ev.midis) playNote(m, t0 + clicksPerBar * clickSec + (ev.t * qMs) / 1000, Math.max(0.12, (ev.d * qMs) / 1000), st.timbre, 0.42);
      if (!listen) for (const ev of extra) for (const m of ev.midis) playNote(m, t0 + clicksPerBar * clickSec + (ev.t * qMs) / 1000, Math.max(0.12, (ev.d * qMs) / 1000), st.timbre, 0.42);
      expRef.current = onsets(passage).map((o) => o.t * qMs); setJudge('');
      const startA = t0 + clicksPerBar * clickSec, lead = (startA - c.currentTime) * 1000;
      if (listen) {
        onsets(passage).forEach((o) => playNote(79, startA + (o.t * qMs) / 1000, 0.2, 'piano', 0.85, true));
        setPhase('listen'); r.timers.push(setTimeout(() => go(false), lead + total * qMs + 350)); return;
      }
      r.startPerf = performance.now() + lead; r.events = []; r.chordDone = new Map(); r.loopAt = []; r.taps = []; r.lastTap = -1e9; r.live = true;
      setPhase('countin');
      r.timers.push(setTimeout(() => setPhase('play'), Math.max(0, lead - 120)));
      r.timers.push(setTimeout(finish, lead + total * qMs + 550));
      r.tick = setInterval(() => {
        const el = performance.now() - r.startPerf;
        if (el < 0) setCount(Math.ceil(-el / (qMs * unit))); else setCursor(Math.min(Math.floor(el / qMs / bar), Math.ceil(total / bar) - 1));
      }, 50);
    };
    if (waiting) goWait(); else if (looping) goLoop(); else go(listenFirst);
  }
  // ---- play-along: a loop over some bars, graded pass by pass ----
  // Each pass is put on the audio clock at the tempo set when it is scheduled, so a tempo change (by hand, or a nudge
  // returned by onPass) starts with the next pass. Each pass is graded at its own tempo.
  function goLoop() {
    const c = ac(), r = R.current, L = Math.max(bar, Math.ceil(total / bar - 1e-6) * bar), nC = Math.round(L / unit);
    const mineOn = onsets(passage).filter((x) => mine(x.staff));
    const q0 = 60000 / tempoRef.current / unit, t0 = c.currentTime + 0.25, startA = t0 + (clicksPerBar * q0 * unit) / 1000, lead = (startA - c.currentTime) * 1000;
    for (let k = 0; k < clicksPerBar; k++) click(t0 + (k * q0 * unit) / 1000, k === 0);
    r.startPerf = performance.now() + lead; r.events = []; r.passes = []; r.live = true; r.handTempo = false; setPasses([]); setPhase('countin');
    const music = [...(a.backing ?? []), ...extra];
    // where each pass sits, in ms from the end of the count-in, and the stretch of key presses it is graded on
    const at: { start: number; q: number; tempo: number; lo: number; hi: number }[] = []; r.loopAt = at; r.chordDone = new Map();
    // grade once the last key press that can count has arrived: input latency, plus the microphone's chord check
    const settle = lat(mode) + 80 + (chordMic ? 200 : 0);
    let clickNo = 0;
    const grade = (k: number) => {
      if (!r.live) return;
      const p = at[k], exp = mineOn.flatMap((x) => x.midis.map((m, j) => ({ t: x.t * p.q, midi: m, id: `${x.staff}:${x.i}:${j}` })));
      const evs = r.events.filter((e) => e.t >= p.lo && e.t < p.hi).map((e) => ({ ...e, t: e.t - p.start }));
      const g = gradePerform(exp, evs, tolMs(p.q * unit), p.q * unit, mode === 'mic' && st.voiceMode);
      r.passes.push({ pp: g.pitchPct, rp: g.rhythmPct, marks: g.marks, tempo: p.tempo }); setPasses(r.passes.map((x) => Math.min(x.pp, x.rp)));
      const auto = !r.handTempo, next = onPass?.(Math.min(g.pitchPct, g.rhythmPct), k, p.tempo, auto);
      if (auto && typeof next === 'number' && next > 0 && next !== tempoRef.current) setTempo(next);
    };
    const sched = (k: number, s0: number) => {
      if (!r.live) return;
      const bpm = tempoRef.current, q = 60000 / bpm / unit, beatSec = q / 1000, clickSec = beatSec * unit, Lsec = L * beatSec;
      const start = (s0 - startA) * 1000, prev = at[k - 1];
      at[k] = { start, q, tempo: bpm, lo: prev ? prev.hi : start - 0.5 * q, hi: start + L * q - 0.5 * q }; setPassTempo(bpm);
      for (let j = 0; j < nC; j++, clickNo++) if (fadeClick(clickNo)) click(s0 + j * clickSec, j % clicksPerBar === 0);
      for (const ev of music) for (const m of ev.midis) playNote(m, s0 + ev.t * beatSec, Math.max(0.12, ev.d * beatSec), st.timbre, 0.42);
      // the next pass goes on the clock just before this one ends, so the loop runs on without a gap; when there is
      // time, this pass is graded first, so a tempo nudge from it starts with the very next pass
      const now = c.currentTime, endMs = (s0 + Lsec - now) * 1000, gradeMs = (startA + at[k].hi / 1000 - now) * 1000 + settle;
      const nextMs = gradeMs + 10 <= endMs - 450 ? endMs - 450 : Math.min(gradeMs + 10, endMs - 150);
      r.timers.push(setTimeout(() => grade(k), Math.max(0, gradeMs)));
      r.timers.push(setTimeout(() => sched(k + 1, s0 + Lsec), Math.max(0, nextMs)));
    };
    sched(0, startA);
    r.timers.push(setTimeout(() => setPhase('play'), Math.max(0, lead - 120)));
    r.tick = setInterval(() => {
      const el = performance.now() - r.startPerf;
      if (el < 0) { setCount(Math.ceil(-el / (q0 * unit))); return; }
      let p = at[0]; for (const x of at) if (x && x.start <= el) p = x;
      setCursor(Math.max(0, Math.min(Math.floor((el - p.start) / p.q / bar), Math.ceil(total / bar) - 1)));
    }, 50);
  }
  /** A tempo change during a loop: it starts with the next pass, and from then on the app leaves the tempo to you. */
  const loopTempo = (v: number) => { R.current.handTempo = true; setTempo(Math.max(40, Math.min(168, v))); };
  function finishLoop() {
    const r = R.current, ps = r.passes, last = ps[ps.length - 1], accs = ps.map((p) => Math.min(p.pp, p.rp)), tempos = ps.map((p) => p.tempo);
    const ok = last.pp >= CFG.phrasePass && last.rp >= CFG.phrasePass, pct = (v: number) => `${Math.round(v * 100)}%`;
    const lo = Math.min(...tempos), hi = Math.max(...tempos), at = lo === hi ? `at ${lo} bpm` : `from ${tempos[0]} bpm, last at ${last.tempo} bpm`;
    const text = `${ps.length} pass${ps.length > 1 ? 'es' : ''} of ${bLabel(loopFrom, loopTo)} ${at}. Best ${pct(Math.max(...accs))}, last ${pct(accs[accs.length - 1])}. The colours show the last pass.`;
    kgRef.current = null;
    setResult({ ok, pp: last.pp, rp: last.rp, colors: marksToColors(last.marks), text, passes: accs }); setPhase('result'); setCursor(null);
    onFinish(ok, { pp: last.pp, rp: last.rp, along: true, passes: accs, tempos });
  }
  function stopNow() {
    const r = R.current, had = looping && r.passes.length > 0;
    clear(); stopAll(); r.wait = null; setWaitColors({});
    if (had) { finishLoop(); return; }
    setPhase('scan'); setLeft(0); setCursor(null);
  }
  // ---- play-along: Wait for me. No beat; each note (or chord) waits until it is played. ----
  const playSpan = (music: SeqEv[], from: number, to: number) => {
    const t = ac().currentTime + 0.02;
    for (const ev of music) if (ev.t >= from - 1e-6 && ev.t < to - 1e-6) for (const m of ev.midis) playNote(m, t + ((ev.t - from) * qMs) / 1000, Math.max(0.15, (ev.d * qMs) / 1000), st.timbre, 0.42);
  };
  const showStep = (w: WaitState) => { const c = { ...w.colors }; for (const id of w.steps[w.i].ids) c[id] = NOW_COLOR; setWaitColors(c); setCursor(w.steps[w.i].bar); };
  function goWait() {
    const r = R.current, steps: WaitState['steps'] = [];
    for (const x of onsets(passage).filter((y) => mine(y.staff))) {
      const last = steps[steps.length - 1];
      if (last && Math.abs(last.t - x.t) < 1e-6) { last.midis.push(...x.midis); last.ids.push(`${x.staff}:${x.i}`); }
      else steps.push({ t: x.t, midis: [...x.midis], ids: [`${x.staff}:${x.i}`], bar: Math.floor((x.t + 1e-6) / bar) });
    }
    if (!steps.length) return;
    const w: WaitState = { steps, i: 0, got: [], first: true, right: 0, wrong: 0, colors: {}, music: [...(a.backing ?? []), ...extra].sort((x, y) => x.t - y.t) };
    r.wait = w; r.events = []; r.live = true; r.startPerf = performance.now();
    playSpan(w.music, 0, steps[0].t); setPhase('play'); showStep(w);
  }
  function waitNote(m: number, source: string) {
    const r = R.current, w = r.wait; if (!w || w.i >= w.steps.length) return;
    const step = w.steps[w.i], free = source === 'mic' && st.voiceMode;
    const got = step.midis.find((x) => x === m || (free && pc(x) === pc(m)));
    if (got == null) { w.first = false; w.wrong++; setMiss(true); r.timers.push(setTimeout(() => setMiss(false), 350)); return; }
    if (!w.got.includes(got)) w.got.push(got);
    if (w.got.length < new Set(step.midis).size) return;
    if (w.first) w.right++;
    for (const id of step.ids) w.colors[id] = w.first ? MARK_COLOR.ok : MARK_COLOR.wrong;
    playSpan(w.music, step.t, w.steps[w.i + 1]?.t ?? Infinity);
    w.i++; w.got = []; w.first = true;
    if (w.i < w.steps.length) showStep(w);
    else { setWaitColors({ ...w.colors }); r.timers.push(setTimeout(finishWait, 500)); }
  }
  const waitRef = useRef(waitNote); waitRef.current = waitNote;
  function finishWait() {
    const r = R.current, w = r.wait; if (!w) return;
    r.wait = null; clear();
    const n = w.steps.length, pp = w.right / n, ok = pp >= CFG.phrasePass;
    const text = `${w.right} of ${n} right first time${w.wrong ? `, ${w.wrong} wrong key${w.wrong > 1 ? 's' : ''}` : ''}. Wait for me does not grade timing.`;
    kgRef.current = null;
    setResult({ ok, pp, rp: pp, colors: w.colors, text, wait: true }); setPhase('result'); setCursor(null);
    onFinish(ok, { pp, rp: pp, along: true, wait: true });
  }
  function finish() {
    const r = R.current; clear(); const tol = tolMs(qMs * unit);
    let ok = false, pp = 0, rp = 0, text = ''; const colors: Record<string, string> = {}; const x: PerfExtra = { pp: 0, rp: 0 };
    if (a.kind === 'rhythm') {
      const os = onsets(passage), g = gradeRhythm(os.map((o) => o.t * qMs), r.taps.filter((t) => t > -0.6 * qMs), tol);
      pp = rp = g.pct; ok = g.pct >= CFG.phrasePass && g.extras <= Math.max(2, os.length * 0.25);
      os.forEach((o, i) => { colors[`${o.staff}:${o.i}`] = MARK_COLOR[g.marks[i]]; });
      const ws = windowsFor(os.map((o) => o.t * qMs), tol), j = g.deltas.map((d, i) => (Number.isNaN(d) ? 'Miss' : judgeOffset(d, ws[i].tol)));
      x.perfect = j.filter((v) => v === 'Perfect').length; x.good = j.filter((v) => v === 'Good').length; x.miss = os.length - x.perfect - x.good;
      const c = (m: Mark) => g.marks.filter((k) => k === m).length;
      text = `${c('ok')} in time, ${c('early')} early, ${c('late')} late, ${c('miss')} missed${g.extras ? `, ${g.extras} extra tap${g.extras > 1 ? 's' : ''}` : ''}. ${timingSummary(g.deltas)?.text ?? ''}`.trim();
    } else {
      const os = onsets(expectP).filter((x) => mine(x.staff)), exp = os.flatMap((o) => o.midis.map((m, j) => ({ t: o.t * qMs, midi: m, id: `${o.staff}:${o.i}:${j}`, free: (a.lhFree && o.staff > 0) || undefined })));
      const g = gradePerform(exp, r.events.filter((e) => e.t > -0.6 * qMs), tol, qMs * unit, mode === 'mic' && st.voiceMode);
      pp = g.pitchPct; rp = g.rhythmPct; ok = pp >= CFG.phrasePass && rp >= CFG.phrasePass;
      if (expectP === passage) for (const [id, m] of Object.entries(g.marks)) { const k = id.split(':').slice(0, 2).join(':'), prev = Object.entries(MARK_COLOR).find(([, c]) => c === colors[k])?.[0] as Mark | undefined; if (!prev || RANK.indexOf(m) > RANK.indexOf(prev)) colors[k] = MARK_COLOR[m]; }
      text = `${g.counts.ok} right and in time, ${g.counts.early} early, ${g.counts.late} late, ${g.counts.wrong} wrong, ${g.counts.miss} missed${g.extras ? `, ${g.extras} extra` : ''}. ${timingSummary(g.deltas)?.text ?? ''}`.trim();
      if (chordMic) text += ' Chords were checked by microphone, which is approximate.';
    }
    {
      // keeping going: judged on the passage as written, against every key press or tap
      const os = onsets(a.kind === 'rhythm' ? passage : expectP).filter((x) => mine(x.staff)), barB = bar;
      const kg = keptGoing(os.map((o) => ({ t: o.t * qMs, bar: Math.floor((o.t + 1e-6) / barB) })), a.kind === 'rhythm' ? r.taps : r.events.map((e) => e.t), qMs * unit);
      if (kg.bars > 1) { x.kept = kg.kept / kg.bars; text += ` Kept going: ${kg.kept} of ${kg.bars} bars${kg.gapBeats >= 2 ? `, longest gap ${kg.gapBeats} beats` : ''}${kg.lost && kg.rejoined ? `; you rejoined ${kg.rejoined === kg.lost ? 'every time' : `${kg.rejoined} of ${kg.lost} times`} after losing your place` : ''}.`; }
      kgRef.current = kg;
    }
    if (tKey && !a.tempo && !tempoOverride && tempo === startTempo && !alongActive) reportTempo(tKey, passage.tempo, ok);
    x.pp = pp; x.rp = rp; if (alongActive) x.along = true;
    setResult({ ok, pp, rp, colors, text }); setPhase('result'); setCursor(null); onFinish(ok, x);
  }
  const showScore = a.kind === 'perform' || a.visual || phase === 'result';
  const range = q.kbRange ?? [60, 84];
  const live = phase === 'play' || phase === 'countin';
  // two staves on a short screen (a folded Duo, a phone in Safari): draw the music a little smaller so it fits above the keys
  const shortTall = passage.staves.length > 1 && phase !== 'result' && short;
  return (
    <div className="col" ref={root}>
      {showScore && <div className={phase === 'result' ? undefined : 'perf-score' + (passage.staves.length > 1 ? ' tall' : '')}><Score spec={{ passage, colors: phase === 'result' ? result?.colors : waiting && phase === 'play' ? waitColors : undefined }} hide={phase === 'play' && cursor != null && look && !waiting ? (look === 2 ? [cursor - 1, cursor] : [cursor]) : undefined} cursor={phase === 'play' && st.showCursor ? cursor : null} scale={shortTall ? Math.min(st.notationScale, 0.78) : st.notationScale} /></div>}
      {/* One block, always in the same place: a fixed-height status area, then the input. Nothing below the score
          changes size between scanning, the count-in and playing, so the keyboard never moves under your hands. */}
      {phase !== 'result' && (
        <div className="col dock">
          <div className="perf-status">
            {phase === 'scan' && <>
              <div className="row">
                <button className="btn sm" aria-label="Slower" disabled={!!tempoOverride || tempo <= 40} onClick={() => setTempo(tempo - 4)}>−</button>
                <span className="chip accent">{tempo} bpm</span>
                <button className="btn sm" aria-label="Faster" disabled={!!tempoOverride || tempo >= 168} onClick={() => setTempo(tempo + 4)}>+</button>
                {alongUI && canAlong && <button className="btn sm" style={{ whiteSpace: 'nowrap' }} aria-haspopup="dialog" aria-pressed={alongActive} onClick={() => { setLeft(0); setSheet(true); }}>Play-along</button>}
                <span className="grow" />
                {stalled ? <span className="small" style={{ color: 'var(--bad)' }} role="status">Sound is paused. Tap Start.</span>
                  : !listenFirst && left > 0 ? <><span className="muted small" aria-live="polite">Starts in {left} s</span><button className="btn sm ghost" onClick={() => setLeft(0)}>Wait</button></>
                    : <span className="muted small">{alongActive ? alongSummary : a.kind === 'perform' ? 'Find your starting position' : 'Ready when you are'}</span>}
              </div>
              <button className="btn primary big" onClick={begin}><Icon name="playtri" size={16} />{listenFirst ? 'Listen' : 'Start now'}</button>
            </>}
            {phase === 'listen' && <div className="center bold" style={{ fontSize: 20 }} aria-live="polite">Listen…</div>}
            {phase === 'countin' && <div className="count" aria-live="assertive">{count || 1}</div>}
            {phase === 'play' && (
              <div className="row">
                {looping ? <>
                  <button className="btn sm" aria-label="Slower from the next pass" disabled={!!tempoOverride || tempo <= 40} onClick={() => loopTempo(tempo - 4)}>−</button>
                  <span className="chip accent" aria-live="polite" title={tempo !== passTempo ? `${tempo} bpm from the next pass` : undefined}>{tempo !== passTempo ? `${passTempo}→${tempo}` : passTempo} bpm</span>
                  <button className="btn sm" aria-label="Faster from the next pass" disabled={!!tempoOverride || tempo >= 168} onClick={() => loopTempo(tempo + 4)}>+</button>
                </> : <span className="chip accent">{tempo} bpm</span>}
                <span className="grow center bold" style={{ fontSize: looping ? 16 : 20, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: !arcade || a.kind !== 'rhythm' ? 'var(--muted)' : judge === 'Perfect' ? 'var(--ok)' : judge === 'Good' ? 'var(--accent)' : 'var(--bad)' }} aria-live="off">{arcade && a.kind === 'rhythm' ? judge || 'Go' : waiting ? <span style={{ color: miss ? 'var(--bad)' : undefined }}>{miss ? 'Not that one' : 'Your turn'}</span> : looping ? `Pass ${passes.length + 1}${passes.length ? ` · last ${Math.round(passes[passes.length - 1] * 100)}%` : ''}` : 'Keep going'}</span>
                <button className="btn sm" onClick={stopNow}><Icon name="stop" size={14} />Stop</button>
              </div>
            )}
          </div>
          {a.kind === 'rhythm'
            ? (mode === 'mic' ? <MicBar /> : <button className={'tappad' + (hit ? ' hit' : '')} disabled={!live} onPointerDown={(e) => { e.preventDefault(); emitTap('screen'); }}>{live ? 'Tap here, or press any key' : 'You will tap here'}</button>)
            : a.pads ? <div className="pads" role="group" aria-label="Left hand and right hand pads"><button className="tappad" disabled={!live} onPointerDown={(e) => { e.preventDefault(); emitNote(48, 'screen'); }}>Left hand<br /><span className="small">lower line · keys A–G</span></button><button className="tappad" disabled={!live} onPointerDown={(e) => { e.preventDefault(); emitNote(72, 'screen'); }}>Right hand<br /><span className="small">upper line · keys H–L</span></button></div>
            : mode === 'mic' ? <>{chordMic && <div className="small muted">Chords are checked by microphone. This is approximate: Keys or MIDI are exact.</div>}<MicBar /></>
              : mode === 'midi' ? <MidiBar /> : <Keyboard lo={range[0]} hi={range[1]} />}
        </div>
      )}
      {phase === 'result' && result && (
        <div className="col" style={{ gap: 8 }}>
          <div className="grid2">
            {kgRef.current && kgRef.current.bars > 1 && <div className="card center kept" style={{ gridColumn: '1 / -1' }}><div className="bigstat">{kgRef.current.kept}/{kgRef.current.bars}</div><div className="small muted">bars where you kept going, the skill that matters most in sight-reading</div></div>}
            {result.wait ? <div className="card center" style={{ gridColumn: '1 / -1' }}><div className="bigstat">{Math.round(result.pp * 100)}%</div><div className="small muted">right first time</div></div> : <>
            <div className="card center"><div className="bigstat">{Math.round(result.pp * 100)}%</div><div className="small muted">{a.kind === 'rhythm' ? 'in time' : 'pitch'}</div></div>
            {a.kind === 'perform' && <div className="card center"><div className="bigstat">{Math.round(result.rp * 100)}%</div><div className="small muted">rhythm</div></div>}</>}
            {a.kind === 'rhythm' && <div className="card center"><div className="bigstat">{tempo}</div><div className="small muted">bpm</div></div>}
          </div>
          {result.passes && result.passes.length > 1 && <div className="row" style={{ flexWrap: 'wrap', gap: 6 }} aria-label="Accuracy of each pass">{result.passes.map((v, i) => <span key={i} className={'chip' + (v >= CFG.phrasePass ? ' ok' : '')}>{i + 1}: {Math.round(v * 100)}%</span>)}</div>}
          <div className="small">{result.text}</div>
          {result.wait ? <div className="small muted mark-key"><span style={{ color: MARK_COLOR.ok }}>● right first time</span> <span style={{ color: MARK_COLOR.wrong }}>● after a wrong key</span></div> : <div className="small muted mark-key" aria-label="Colour key: green right and in time, orange early, pink late, purple wrong note, grey missed"><span style={{ color: MARK_COLOR.ok }}>● in time</span> <span style={{ color: MARK_COLOR.early }}>● early</span> <span style={{ color: MARK_COLOR.late }}>● late</span>{a.kind === 'perform' && <> <span style={{ color: MARK_COLOR.wrong }}>● wrong note</span></>} <span style={{ color: MARK_COLOR.miss }}>● missed</span></div>}
          <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => { stopAll(); playPassage(expectP, tempo * unit); }}><Icon name="playtri" size={14} />Hear how it goes</button>
        </div>
      )}
      {sheet && createPortal(<Sheet title="Play-along" onClose={() => setSheet(false)}>
        <div className="col" style={{ gap: 14 }}>
          <label className="col" style={{ gap: 4 }}><span className="bold">Tempo: {tempo} bpm <span className="muted small">({Math.round((tempo / full.tempo) * 100)}% of {full.tempo})</span></span>
            <input type="range" min={40} max={120} step={5} value={Math.round((tempo / full.tempo) * 20) * 5} disabled={!!tempoOverride} aria-label="Tempo, percent of the marked tempo" onChange={(e) => setTempo(Math.max(20, Math.round((full.tempo * Number(e.target.value)) / 100)))} /></label>
          {twoHands && <div className="col" style={{ gap: 4 }}><span className="bold">You play</span><div className="seg" role="group" aria-label="You play">
            {([[undefined, 'Both hands'], [0, 'Right hand'], [1, 'Left hand']] as [0 | 1 | undefined, string][]).map(([h, l]) => <button key={l} aria-pressed={opt.hand === h} onClick={() => setOpt({ ...opt, hand: h })}>{l}</button>)}</div>
            {opt.hand != null && <span className="small muted">The app plays the other hand. Only your hand is marked.</span>}</div>}
          <div className="col" style={{ gap: 4 }}><span className="bold">Teacher plays</span><div className="seg" role="group" aria-label="Teacher plays">
            {([[undefined, 'Nothing'], ['bass', 'Bass notes'], ['chords', 'Chords']] as [Along['duet'], string][]).map(([d, l]) => <button key={l} aria-pressed={opt.duet === d} onClick={() => setOpt({ ...opt, duet: d })}>{l}</button>)}</div></div>
          <div className="col" style={{ gap: 4 }}><span className="bold">Wait for me</span><div className="seg" role="group" aria-label="Wait for me">
            <button aria-pressed={!opt.wait} onClick={() => setOpt({ ...opt, wait: false })}>Off</button><button aria-pressed={!!opt.wait} onClick={() => setOpt({ ...opt, wait: true })}>On</button></div>
            <span className="small muted">No beat. Each note waits until you play it. Not timed.</span></div>
          {nBars > 1 && <div className="col" style={{ gap: 4 }}><span className="bold">Bars</span><div className="seg" role="group" aria-label="Bars">
            <button aria-pressed={!opt.loop} onClick={() => setOpt({ ...opt, loop: false })}>All</button><button aria-pressed={!!opt.loop} onClick={() => setOpt({ ...opt, loop: true })}>{opt.wait ? 'Some bars' : 'Loop some bars'}</button></div>
            {opt.loop && <div className="row">
              <select aria-label="From bar" value={loopFrom} onChange={(e) => { const f = Number(e.target.value); setOpt({ ...opt, from: f, to: Math.max(f, loopTo) }); }}>{Array.from({ length: nBars }, (_, i) => <option key={i} value={i}>From {bName(i)}</option>)}</select>
              <select aria-label="To bar" value={loopTo} onChange={(e) => setOpt({ ...opt, to: Number(e.target.value) })}>{Array.from({ length: nBars - loopFrom }, (_, i) => <option key={i} value={i + loopFrom}>to {bName(i + loopFrom)}</option>)}</select></div>}
            {opt.loop && <span className="small muted">{opt.wait ? 'Wait for me plays these bars once.' : 'They play round until you tap Stop. Each pass gets a score.'}</span>}</div>}
          <button className="btn primary" onClick={() => setSheet(false)}>Done</button>
        </div>
      </Sheet>, document.body)}
    </div>
  );
}
