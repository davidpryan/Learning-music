import { useShort } from './short';
// Reading and rhythm at tempo: scan, count-in, play with the metronome, then a marked-up result.
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Answer, Question } from '../exercises';
import { Score } from '../notation';
import { barLen, onsets, totalBeats } from '../passage';
import { ac, click, playNote, stopAll, drum } from '../audio';
import { onNote, onTap, emitTap, emitNote, onMicOnset, micFrame } from '../input';
import { checkChord, groupOnsets, nearestGroup } from '../chord';
import { gradePerform, gradeRhythm, tolMs, MARK_COLOR, Mark, windowsFor, judgeOffset, timingSummary, keptGoing } from '../grade';
import { CFG } from '../config';
import { tempoFor, reportTempo } from '../sched';
import { useS, InputMode } from '../store';
import { Keyboard } from './Keyboard';
import { MicBar, MidiBar, Icon, playPassage } from './common';

export interface PerfExtra { pp: number; rp: number; perfect?: number; good?: number; miss?: number; kept?: number }
type PA = Extract<Answer, { kind: 'rhythm' | 'perform' }>;
const RANK: Mark[] = ['ok', 'early', 'late', 'wrong', 'miss'];

export function Performer({ a, q, mode, onFinish, scan = CFG.scanSeconds, tempoOverride, arcade }: { a: PA; q: Question; mode: InputMode; onFinish: (ok: boolean, x: PerfExtra) => void; scan?: number; tempoOverride?: number; arcade?: boolean }) {
  const s = useS(), st = s.profile.settings, short = useShort();
  const passage = a.passage, expectP = a.kind === 'perform' ? a.expect ?? passage : passage;
  // the beat: a dotted quarter in 6/8 and 12/8, a half note in cut time (2/2), otherwise a quarter
  const unit = passage.time[1] === 8 ? 1.5 : passage.time[1] === 2 ? 2 : 1, bar = barLen(passage.time), clicksPerBar = Math.max(1, Math.round(bar / unit));
  const tKey = a.kind === 'perform' ? a.tempoKey : 'rhythm';
  const startTempo = useMemo(() => tempoOverride || a.tempo || (tKey ? tempoFor(tKey, passage.tempo) : passage.tempo), []);
  const [tempo, setTempo] = useState(startTempo);
  const qMs = 60000 / tempo / unit, total = totalBeats(passage.staves[0].notes);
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
  const [result, setResult] = useState<null | { ok: boolean; pp: number; rp: number; colors: Record<string, string>; text: string }>(null);
  const R = useRef({ startPerf: 0, events: [] as { t: number; midi: number }[], taps: [] as number[], timers: [] as any[], live: false, lastTap: -1e9, tick: null as any, chordDone: new Map<number, Set<number>>() });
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
      const q = qMsRef.current, t = p.at - r.startPerf - lat('mic');
      const groups = groupOnsets(onsets(expectP).map((o) => ({ t: o.t * q, midis: o.midis })), 1), k = nearestGroup(groups, t); if (k < 0) return;
      const exp = groups[k].midis;
      // notes that may still be ringing: the chord before, and any backing part sounding now
      const ignore = [...(groups[k - 1]?.midis ?? []), ...(a.backing ?? []).filter((ev) => ev.t * q <= t + 50 && (ev.t + ev.d) * q + 300 >= t).flatMap((ev) => ev.midis)].filter((m) => !exp.includes(m));
      const res = checkChord(fr.buf, fr.sr, exp, { ignore });
      const got = r.chordDone.get(k) ?? new Set<number>(); r.chordDone.set(k, got);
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
      // After the count-in the click can fade (beats 2 and 4, beat 1, every other bar, or none) so the pulse has to come from you.
      const sounds = (k: number) => { if (k < clicksPerBar || listen) return true; const j = k - clicksPerBar, beat = j % clicksPerBar, b = Math.floor(j / clicksPerBar);
        switch (a.clicks ?? 'all') { case '24': return clicksPerBar === 4 ? beat % 2 === 1 : beat !== 0; case '1': return beat === 0; case 'gaps': return b % 2 === 0; case 'none': return false; default: return true; } };
      for (let k = 0; k < clicksPerBar + nClicks; k++) { if (sounds(k)) click(t0 + k * clickSec, k % clicksPerBar === 0); if (arcade && !listen) { if (k % 2 === 0) drum(t0 + k * clickSec, 'kick'); drum(t0 + (k + 0.5) * clickSec, 'hat'); } }
      // music to play along with: the other hand, a duet part or a backing
      if (a.backing && !listen) for (const ev of a.backing) for (const m of ev.midis) playNote(m, t0 + clicksPerBar * clickSec + (ev.t * qMs) / 1000, Math.max(0.12, (ev.d * qMs) / 1000), st.timbre, 0.42);
      expRef.current = onsets(passage).map((o) => o.t * qMs); setJudge('');
      const startA = t0 + clicksPerBar * clickSec, lead = (startA - c.currentTime) * 1000;
      if (listen) {
        onsets(passage).forEach((o) => playNote(79, startA + (o.t * qMs) / 1000, 0.2, 'piano', 0.85, true));
        setPhase('listen'); r.timers.push(setTimeout(() => go(false), lead + total * qMs + 350)); return;
      }
      r.startPerf = performance.now() + lead; r.events = []; r.chordDone = new Map(); r.taps = []; r.lastTap = -1e9; r.live = true;
      setPhase('countin');
      r.timers.push(setTimeout(() => setPhase('play'), Math.max(0, lead - 120)));
      r.timers.push(setTimeout(finish, lead + total * qMs + 550));
      r.tick = setInterval(() => {
        const el = performance.now() - r.startPerf;
        if (el < 0) setCount(Math.ceil(-el / (qMs * unit))); else setCursor(Math.min(Math.floor(el / qMs / bar), Math.ceil(total / bar) - 1));
      }, 50);
    };
    go(listenFirst);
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
      const os = onsets(expectP), exp = os.flatMap((o) => o.midis.map((m, j) => ({ t: o.t * qMs, midi: m, id: `${o.staff}:${o.i}:${j}`, free: (a.lhFree && o.staff > 0) || undefined })));
      const g = gradePerform(exp, r.events.filter((e) => e.t > -0.6 * qMs), tol, qMs * unit, mode === 'mic' && st.voiceMode);
      pp = g.pitchPct; rp = g.rhythmPct; ok = pp >= CFG.phrasePass && rp >= CFG.phrasePass;
      if (expectP === passage) for (const [id, m] of Object.entries(g.marks)) { const k = id.split(':').slice(0, 2).join(':'), prev = Object.entries(MARK_COLOR).find(([, c]) => c === colors[k])?.[0] as Mark | undefined; if (!prev || RANK.indexOf(m) > RANK.indexOf(prev)) colors[k] = MARK_COLOR[m]; }
      text = `${g.counts.ok} right and in time, ${g.counts.early} early, ${g.counts.late} late, ${g.counts.wrong} wrong, ${g.counts.miss} missed${g.extras ? `, ${g.extras} extra` : ''}. ${timingSummary(g.deltas)?.text ?? ''}`.trim();
      if (chordMic) text += ' Chords were checked by microphone, which is approximate.';
    }
    {
      // keeping going: judged on the passage as written, against every key press or tap
      const os = onsets(a.kind === 'rhythm' ? passage : expectP), barB = bar;
      const kg = keptGoing(os.map((o) => ({ t: o.t * qMs, bar: Math.floor((o.t + 1e-6) / barB) })), a.kind === 'rhythm' ? r.taps : r.events.map((e) => e.t), qMs * unit);
      if (kg.bars > 1) { x.kept = kg.kept / kg.bars; text += ` Kept going: ${kg.kept} of ${kg.bars} bars${kg.gapBeats >= 2 ? `, longest gap ${kg.gapBeats} beats` : ''}${kg.lost && kg.rejoined ? `; you rejoined ${kg.rejoined === kg.lost ? 'every time' : `${kg.rejoined} of ${kg.lost} times`} after losing your place` : ''}.`; }
      kgRef.current = kg;
    }
    if (tKey && !a.tempo && !tempoOverride && tempo === startTempo) reportTempo(tKey, passage.tempo, ok);
    x.pp = pp; x.rp = rp;
    setResult({ ok, pp, rp, colors, text }); setPhase('result'); setCursor(null); onFinish(ok, x);
  }
  const showScore = a.kind === 'perform' || a.visual || phase === 'result';
  const range = q.kbRange ?? [60, 84];
  const live = phase === 'play' || phase === 'countin';
  // two staves on a short screen (a folded Duo, a phone in Safari): draw the music a little smaller so it fits above the keys
  const shortTall = passage.staves.length > 1 && phase !== 'result' && short;
  return (
    <div className="col" ref={root}>
      {showScore && <div className={phase === 'result' ? undefined : 'perf-score' + (passage.staves.length > 1 ? ' tall' : '')}><Score spec={{ passage, colors: phase === 'result' ? result?.colors : undefined }} hide={phase === 'play' && cursor != null && look ? (look === 2 ? [cursor - 1, cursor] : [cursor]) : undefined} cursor={phase === 'play' && st.showCursor ? cursor : null} scale={shortTall ? Math.min(st.notationScale, 0.78) : st.notationScale} /></div>}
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
                <span className="grow" />
                {stalled ? <span className="small" style={{ color: 'var(--bad)' }} role="status">Sound is paused. Tap Start.</span>
                  : !listenFirst && left > 0 ? <><span className="muted small" aria-live="polite">Starts in {left} s</span><button className="btn sm ghost" onClick={() => setLeft(0)}>Wait</button></>
                    : <span className="muted small">{a.kind === 'perform' ? 'Find your starting position' : 'Ready when you are'}</span>}
              </div>
              <button className="btn primary big" onClick={begin}><Icon name="playtri" size={16} />{listenFirst ? 'Listen' : 'Start now'}</button>
            </>}
            {phase === 'listen' && <div className="center bold" style={{ fontSize: 20 }} aria-live="polite">Listen…</div>}
            {phase === 'countin' && <div className="count" aria-live="assertive">{count || 1}</div>}
            {phase === 'play' && (
              <div className="row">
                <span className="chip accent">{tempo} bpm</span>
                <span className="grow center bold" style={{ fontSize: 20, color: !arcade || a.kind !== 'rhythm' ? 'var(--muted)' : judge === 'Perfect' ? 'var(--ok)' : judge === 'Good' ? 'var(--accent)' : 'var(--bad)' }} aria-live="off">{arcade && a.kind === 'rhythm' ? judge || 'Go' : 'Keep going'}</span>
                <button className="btn sm" onClick={() => { clear(); stopAll(); setPhase('scan'); setLeft(0); }}><Icon name="stop" size={14} />Stop</button>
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
            <div className="card center"><div className="bigstat">{Math.round(result.pp * 100)}%</div><div className="small muted">{a.kind === 'rhythm' ? 'in time' : 'pitch'}</div></div>
            {a.kind === 'perform' && <div className="card center"><div className="bigstat">{Math.round(result.rp * 100)}%</div><div className="small muted">rhythm</div></div>}
            {a.kind === 'rhythm' && <div className="card center"><div className="bigstat">{tempo}</div><div className="small muted">bpm</div></div>}
          </div>
          <div className="small">{result.text}</div>
          <div className="small muted mark-key" aria-label="Colour key: green right and in time, orange early, pink late, purple wrong note, grey missed"><span style={{ color: MARK_COLOR.ok }}>● in time</span> <span style={{ color: MARK_COLOR.early }}>● early</span> <span style={{ color: MARK_COLOR.late }}>● late</span>{a.kind === 'perform' && <> <span style={{ color: MARK_COLOR.wrong }}>● wrong note</span></>} <span style={{ color: MARK_COLOR.miss }}>● missed</span></div>
          <button className="btn sm" style={{ alignSelf: 'flex-start' }} onClick={() => { stopAll(); playPassage(expectP, tempo * unit); }}><Icon name="playtri" size={14} />Hear how it goes</button>
        </div>
      )}
    </div>
  );
}
