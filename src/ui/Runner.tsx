import { StaffInput } from './StaffInput';
import { useShort } from './short';
// The shared question runner: asks any exercise, takes any input, grades, records, gives feedback.
import { useEffect, useRef, useState } from 'react';
import { EX, exParams, Question, Slot, Answer } from '../exercises';
import { mulberry, label, fromMidi, pc } from '../music';
import { freshSeed } from '../gen';
import { Score } from '../notation';
import { onNote } from '../input';
import { stopAll, playSeq, sfx, audioState } from '../audio';
import { matchStep, gradeByEar, byEarText, MARK_COLOR, Mark } from '../grade';
import { record, isWeakItem } from '../sched';
import { pickFresh, forget } from '../pick';
import { get, set, useS, InputMode } from '../store';
import { CFG } from '../config';
import { Keyboard, KeyMark } from './Keyboard';
import { Icon, InputSwitch, MicBar, MidiBar } from './common';
import { Performer, PerfExtra } from './Perform';
import { MatchArea, VizView, PatternArea, PanelArea } from '../synthload';

export interface RunItem { ex: string; preset: Record<string, any>; skillId?: string; /** A planned check fixes the question in advance. */ seed?: number }
export interface RunnerProps {
  items: RunItem[]; count: number; ctx: string; auto?: boolean; combo?: number; seedBase?: number; scan?: number; tempoOverride?: number;
  onAnswer?: (ok: boolean, q: Question, x?: PerfExtra) => void; onDone: (r: { correct: number; total: number }) => void; bare?: boolean; question?: Question; noReplay?: boolean; arcade?: boolean;
}

function makeQ(it: RunItem, idx: number, seedBase?: number): Question {
  const params = exParams(it.ex, it.preset);
  const reps = it.skillId ? get().skills[it.skillId]?.recent.length ?? 0 : 0;
  if (EX[it.ex].track === 'ear' && reps > 5) params.rot = true;
  // Once a one-knob match is familiar, the target's picture is hidden: match by ear alone.
  if (it.ex === 'S5' && reps > 6) params.show = false;
  if (it.seed != null) return EX[it.ex].gen(params, mulberry(it.seed));
  // Seeded runs (daily challenge, fixed stages) keep their own history so they stay the same for everyone.
  const bucket = `${it.ex}:${JSON.stringify(it.preset)}` + (seedBase != null ? `:seed${seedBase}` : '');
  if (seedBase != null && idx === 0) forget(bucket);
  return pickFresh(bucket, (k) => EX[it.ex].gen(params, mulberry(seedBase != null ? seedBase + idx * 101 + k * 7 : freshSeed())), (item) => isWeakItem(it.skillId, item));
}

export function Runner(p: RunnerProps) {
  const s = useS(), settings = s.profile.settings;
  const [i, setI] = useState(0), [tryN, setTryN] = useState(0);
  const [q, setQ] = useState<Question>(() => p.question ?? makeQ(p.items[0], 0, p.seedBase));
  const [res, setRes] = useState<null | { ok: boolean; xp: number }>(null), [hint, setHint] = useState(false), [heard, setHeard] = useState(false);
  /** The rhythm of a phrase played back by ear, when it was checked. */
  const [rhy, setRhy] = useState<null | ByEar>(null);
  const R = useRef({ t0: performance.now(), correct: 0, timer: null as any, done: false });
  const item = p.items[i % p.items.length], a = q.answer;
  const isPerf = a.kind === 'rhythm' || a.kind === 'perform';
  const hasAlt = a.kind === 'steps' && !!a.alt;
  const mode0: InputMode = a.kind === 'slots' ? 'choice' : settings.input === 'choice' && !hasAlt ? 'screen' : settings.input;
  const mode: InputMode = mode0 === 'mic' && (a as any).pads ? 'screen' : mode0;

  useEffect(() => {
    R.current.t0 = performance.now();
    if (import.meta.env.DEV) (window as any).__q = q; // test hook, stripped from production builds
    setHeard(false);
    // Autoplay only when audio is already running; otherwise the notes would pile up silently until the next tap.
    if (q.play && audioState() === 'running') { try { const d = q.play(); R.current.t0 = performance.now() + d * 1000; setHeard(true); } catch { /* audio needs a tap first */ } }
  }, [q]);
  const hear = () => { stopAll(); try { const d = q.play!(); if (!heard) R.current.t0 = performance.now() + d * 1000; setHeard(true); } catch { /* no audio */ } };
  useEffect(() => () => { clearTimeout(R.current.timer); stopAll(); }, []);

  const next = () => {
    clearTimeout(R.current.timer); stopAll();
    if (i + 1 >= p.count) { if (!R.current.done) { R.current.done = true; p.onDone({ correct: R.current.correct, total: p.count }); } return; }
    setI(i + 1); setQ(makeQ(p.items[(i + 1) % p.items.length], i + 1, p.seedBase)); setRes(null); setHint(false); setTryN(0); setRhy(null);
  };
  const finish = (ok: boolean, used: string = mode, x?: PerfExtra, given?: string[]) => {
    if (res) return;
    const ms = Math.max(0, performance.now() - R.current.t0);
    // with play-along on (another hand, a loop, Wait for me) the pass is practice: it does not review the skill
    const xp = record({ skillId: x?.along ? undefined : item.skillId, ex: item.ex, ctx: p.ctx, correct: ok, ms, input: used, hinted: hint, pp: x?.pp, rp: x?.rp, item: q.item, combo: p.combo });
    try { q.answered?.(ok); } catch { /* bookkeeping only */ }
    if (ok) sfx(isPerf ? 'win' : 'ok');
    if (ok) R.current.correct++;
    // a miss always sounds the right answer
    let afterSec = 0;
    if (q.after && !isPerf) { stopAll(); try { afterSec = Number(q.after(ok, given)) || 0; } catch { /* no audio yet */ } }
    else if (!ok && a.kind === 'steps') { stopAll(); try { playSeq(a.steps.map((st, k) => ({ t: k * 0.55, d: 0.55, midis: st })), 60, settings.timbre, 0.25, false); } catch { /* no audio yet */ } }
    setRes({ ok, xp }); p.onAnswer?.(ok, q, x);
    if (p.auto) R.current.timer = setTimeout(next, isPerf ? 1800 : ok ? 650 : 1300);
    // with a rhythm result there is something to read, so Next waits for a tap
    else if (ok && !isPerf && !x) R.current.timer = setTimeout(next, 800 + Math.min(4, afterSec) * 1000);   // time to hear the resolution
  };
  const retry = () => { setRes(null); setTryN(tryN + 1); };

  const short = useShort();
  return (
    <div className="col">
      {!p.bare && (
        <div className="row run-head">
          <span className="chip" aria-label={`Question ${i + 1} of ${p.count}`}>{i + 1} / {p.count > 900 ? '∞' : p.count}</span>
          <span className="grow" />
          {a.kind === 'steps' && !isPerf && mode === 'screen' && <button className="btn sm" aria-pressed={!!settings.staffEntry} aria-label={settings.staffEntry ? 'Writing on the staff. Switch to keys' : 'Write on staff'} style={res ? { visibility: 'hidden' } : undefined} disabled={!!res} onClick={() => set((x) => { x.profile.settings.staffEntry = !x.profile.settings.staffEntry; })}>{settings.staffEntry ? 'Use keys' : 'Write on staff'}</button>}
          {!isPerf && a.kind !== 'pattern' && a.kind !== 'panel' && <button className="btn sm" style={res ? { visibility: 'hidden' } : undefined} onClick={() => setHint(true)} disabled={hint || !!res}><Icon name="hint" size={14} />Hint</button>}
          {!p.auto && <button className="btn sm ghost" style={res ? { visibility: 'hidden' } : undefined} disabled={!!res} onClick={() => finish(false)}>{isPerf ? 'Skip' : a.kind === 'match' || a.kind === 'pattern' ? 'Give up' : 'Show answer'}</button>}
        </div>
      )}
      <div>
        <div className="prompt">{q.prompt}</div>
        {q.sub && <div className="muted small" style={{ marginTop: 2 }}>{q.sub}</div>}
      </div>
      {q.viz && <VizView v={q.viz} />}
      {q.score && !isPerf && <Score spec={res && !res.ok && q.reveal ? q.reveal : q.score} scale={short ? Math.min(settings.notationScale, 0.8) : settings.notationScale} />}
      {q.kb && <Keyboard lo={q.kbRange?.[0] ?? 48} hi={q.kbRange?.[1] ?? 72} marks={Object.fromEntries(q.kb.map((m) => [m, 'accent' as KeyMark]))} display short labels={false} />}
      {/* The sound button keeps one place and one size whether or not the sound has played yet. */}
      {q.play && !p.noReplay && <button className={'btn big' + (heard ? '' : ' primary')} onClick={hear}><Icon name={heard ? 'replay' : 'playtri'} size={16} />{heard ? 'Hear it again' : 'Play the sound'}</button>}

      {a.kind === 'steps' && !isPerf && (
        <>
          {!p.bare && <InputSwitch choice={hasAlt} />}
          {mode === 'choice' && a.alt
            ? <SlotsArea key={`s${i}`} slots={a.alt} done={!!res} hint={hint} onFinish={(ok, g) => finish(ok, 'choice', undefined, g)} />
            : <StepsArea key={`k${i}`} q={q} a={a} mode={mode} done={!!res} ok={res?.ok} labels={hint || undefined} onFinish={(ok, used, r) => { setRhy(r ?? null); finish(ok, used, r ? { pp: 1, rp: r.pct } : undefined); }} />}
        </>
      )}
      {a.kind === 'match' && <MatchArea key={`m${i}`} q={q} a={a} done={!!res} ok={res?.ok} hint={hint} onHint={() => setHint(true)} onFinish={(ok) => finish(ok, 'synth')} />}
      {a.kind === 'pattern' && <PatternArea key={`t${i}`} a={a} done={!!res} ok={res?.ok} onHint={() => setHint(true)} onFinish={(ok) => finish(ok, 'synth')} />}
      {a.kind === 'panel' && <PanelArea key={`n${i}`} a={a} done={!!res} ok={res?.ok} onFinish={(ok) => finish(ok, 'synth')} />}
      {a.kind === 'slots' && <SlotsArea key={`s${i}`} slots={a.slots} done={!!res} hint={hint} onFinish={(ok, g) => finish(ok, 'choice', undefined, g)} />}
      {isPerf && (
        <>
          {!p.bare && !res && <InputSwitch noMic={!!(a as any).pads} />}
          <Performer key={`p${i}-${tryN}`} a={a as any} q={q} mode={mode} scan={p.scan ?? (p.bare && p.ctx === 'lesson' ? 0 : undefined)} tempoOverride={p.tempoOverride} arcade={p.arcade} alongUI={!p.bare && p.ctx !== 'lesson' && p.ctx !== 'game' && p.ctx !== 'placement'} onFinish={(ok, x) => finish(ok, mode, x)} />
        </>
      )}

      {hint && !res && a.kind === 'steps' && <div className="chip accent" style={{ alignSelf: 'flex-start' }}>Hint: {a.steps.length > 1 ? 'it starts on ' : 'it includes '}{label(fromMidi(a.steps[0][0]))}</div>}
      {res && (
        <div className={'feedback run-foot ' + (res.ok ? 'ok' : 'bad')} role="status" aria-live="polite">
          <Icon name={res.ok ? 'check' : 'x'} />
          <div className="txt">{isPerf ? (res.ok ? 'Passed' : `Not yet: aim for ${Math.round(CFG.phrasePass * 100)}% on both`) : res.ok ? 'Correct' : rhy ? 'Right notes, rhythm not yet' : 'Not quite'}{!isPerf && <span>{q.explain}</span>}{rhy && <span className="rhythm-line">{rhy.text} <Dots marks={rhy.marks} /></span>}</div>
          {res.ok && res.xp > 0 && <span className="chip ok" aria-label={`${res.xp} experience points`}>+{res.xp} XP</span>}
          {/* Next sits inside the bar, and the bar sticks to the bottom of the screen, so it is never cut off */}
          {!p.auto && (!res.ok || rhy) && !isPerf && <button className="btn primary" onClick={next} autoFocus>{i + 1 >= p.count ? 'Finish' : 'Next'}</button>}
        </div>
      )}
      {!q.score && res && q.reveal && <Score spec={q.reveal} scale={settings.notationScale} />}
      {res && !p.auto && isPerf && (
        <div className="row run-foot plain">
          {isPerf && <button className="btn grow" onClick={retry}><Icon name="replay" size={16} />Try again</button>}
          <button className="btn primary grow" onClick={next} autoFocus>{i + 1 >= p.count ? 'Finish' : 'Next'}</button>
        </div>
      )}
    </div>
  );
}

interface ByEar { pct: number; marks: Mark[]; text: string }
/** One dot per note: green in time, orange early, pink late, grey missed. */
const Dots = ({ marks }: { marks: Mark[] }) => <span className="rhythm-dots" aria-hidden="true">{marks.map((m, k) => <i key={k} style={{ background: MARK_COLOR[m] }} />)}</span>;

function StepsArea({ q, a, mode, done, ok, labels, onFinish }: { q: Question; a: Extract<Answer, { kind: 'steps' }>; mode: InputMode; done: boolean; ok?: boolean; labels?: boolean; onFinish: (ok: boolean, used?: string, rhy?: ByEar) => void }) {
  const voice = get().profile.settings.voiceMode, onStaff = !!useS().profile.settings.staffEntry;
  const [idx, setIdx] = useState(0), [sel, setSel] = useState<number[]>([]), [marks, setMarks] = useState<Record<number, KeyMark>>({});
  const st = useRef({ idx: 0, sel: [] as number[], first: -1, done: false, times: [] as number[] });
  const range = q.kbRange ?? [60, 84];
  // the rhythm is checked when asked for, or by default when the notes come from keys or MIDI (a voice's onsets are too loose)
  const rh = a.rhythm && a.steps.length > 1 && (a.rhythm.mode === 'need' || mode !== 'mic') ? a.rhythm : undefined;
  const advance = (good: boolean, src: string, t?: number) => {
    const c = st.current;
    if (!good) { c.done = true; onFinish(false, src); return; }
    if (t != null) c.times.push(t);
    if (c.idx + 1 >= a.steps.length) {
      c.done = true;
      if (rh && c.times.length === a.steps.length) {
        const g = gradeByEar(rh.beats, c.times, rh.beatMs), pct = g.inTime / Math.max(1, g.marks.length);
        onFinish(rh.mode === 'need' ? pct >= CFG.phrasePass : true, src, { pct, marks: g.marks, text: byEarText(g) }); return;
      }
      onFinish(true, src); return;
    }
    c.idx++; c.sel = []; c.first = -1; setIdx(c.idx); setSel([]);
  };
  const evalChord = (src: string) => { const c = st.current; advance(matchStep(a.steps[c.idx], c.sel, a.octaveFree, a.bass, src === 'mic' ? c.first : undefined), src); };
  useEffect(() => onNote((e) => {
    const c = st.current; if (c.done) return;
    if ((e.source === 'mic' && mode !== 'mic') || (e.source === 'screen' && mode !== 'screen')) return;
    const exp = a.steps[c.idx];
    if (exp.length === 1) {
      const good = matchStep(exp, [e.midi], a.octaveFree || (e.source === 'mic' && voice));
      setMarks((m) => ({ ...m, [e.midi]: good ? 'ok' : 'bad' })); advance(good, e.source, e.t);
    } else {
      if (e.source === 'screen' && c.sel.includes(e.midi)) c.sel = c.sel.filter((x) => x !== e.midi); else if (!c.sel.includes(e.midi)) c.sel = [...c.sel, e.midi];
      if (c.first < 0) c.first = e.midi;
      setSel(c.sel);
      if (e.source !== 'screen' && c.sel.length >= exp.length) evalChord(e.source);
    }
  }), [mode]);
  // after a miss, show the right keys
  const reveal: Record<number, KeyMark> = {};
  if (done && ok === false) for (const m of a.steps[st.current.idx]) { let k = m; if (a.octaveFree) { k = range[0] + ((pc(m) - pc(range[0]) + 12) % 12); if (m >= range[0] && m <= range[1]) k = m; } reveal[k] = 'ok'; }
  const multi = a.steps[idx].length > 1;
  return (
    <div className="col" style={{ gap: 8 }}>
      {a.steps.length > 1 && <div className="row"><span className="chip">Step {Math.min(idx + 1, a.steps.length)} of {a.steps.length}</span><div className="grow"><div className="bar"><i style={{ width: `${(idx / a.steps.length) * 100}%` }} /></div></div></div>}
      {mode === 'mic' && <><MicBar /><div className="small muted">{multi ? 'Sing or play the chord one note at a time, lowest first.' : 'Sing or play the note. Hold it steady.'}</div></>}
      {mode === 'midi' && <MidiBar />}
      {mode === 'screen' && !onStaff && <Keyboard lo={range[0]} hi={range[1]} marks={{ ...marks, ...reveal }} selected={sel} labels={labels} />}
      {mode === 'screen' && onStaff && <StaffInput lo={range[0]} hi={range[1]} marks={marks} selected={multi ? sel : undefined} reveal={done && ok === false ? a.steps[st.current.idx] : []} multi={multi} stepKey={idx} disabled={done} />}
      {mode === 'screen' && multi && !done && <button className="btn primary" disabled={!sel.length} onClick={() => evalChord('screen')}>Check chord ({sel.length} selected)</button>}
    </div>
  );
}

function SlotsArea({ slots, done, hint, onFinish }: { slots: Slot[]; done: boolean; hint: boolean; onFinish: (ok: boolean, given: string[]) => void }) {
  const [pick, setPick] = useState<(string | null)[]>(slots.map(() => null));
  const check = (pk: (string | null)[]) => onFinish(pk.every((x, j) => x === slots[j].value), pk.map((x) => x ?? ''));
  const choose = (si: number, c: string) => { if (done) return; const np = [...pick]; np[si] = c; setPick(np); if (slots.length === 1) check(np); };
  return (
    <div className="col">
      {slots.map((sl, si) => {
        const wrong = sl.choices.filter((c) => c !== sl.value), gone = hint ? wrong.filter((_, j) => j % 2 === 0).slice(0, Math.max(0, wrong.length - 1)) : [];
        const tight = !sl.scores && !sl.viz && sl.choices.every((c) => c.length <= 4);
        return (
          <div key={si}>
            {slots.length > 1 && <h3>{sl.label}</h3>}
            <div className={sl.scores || sl.viz ? 'col' : 'choices' + (tight ? ' tight' : '')} role="group" aria-label={sl.label}>
              {sl.choices.map((c, ci) => {
                const cls = done ? (c === sl.value ? ' right' : pick[si] === c ? ' wrong' : '') : gone.includes(c) ? ' gone' : '';
                return <button key={c} className={'choice' + cls} aria-pressed={pick[si] === c} disabled={done || gone.includes(c)} onClick={() => choose(si, c)} style={sl.scores || sl.viz ? { textAlign: 'left', padding: 8 } : undefined}>{c}{done && c === sl.value ? ' ✓' : done && pick[si] === c ? ' ✗' : ''}{sl.scores && <Score spec={sl.scores[ci]} />}{sl.viz && <VizView v={sl.viz[ci]} />}</button>;
              })}
            </div>
          </div>
        );
      })}
      {slots.length > 1 && !done && <button className="btn primary" disabled={pick.some((x) => x == null)} onClick={() => check(pick)}>Check</button>}
    </div>
  );
}
