// "Your piece": choose a piece you are learning, work on it a few bars at a time, and see each section improve.
// Passes here change only profile.piece (section scores and the working tempo): no skill reviews, no lesson credit.
import { useRef, useState } from 'react';
import { useNav } from '../nav';
import { useS, InputMode } from '../store';
import type { Question } from '../exercises';
import { Performer } from '../ui/Perform';
import { TopBar, Icon, Bar, InputSwitch } from '../ui/common';
import { allPieces, findPiece, choosePiece, sections, secScore, weakest, recordPass, finishRun, settleLoop, nextBpm, setSectionLen, pieceRange, barNo, Section, STRONG } from '../piece';
import { barCount } from '../playalong';
import { CFG } from '../config';

export function PieceScreen() {
  const nav = useNav();
  return <><TopBar title="Your piece" onBack={nav.back} /><main className="main col"><PiecePractice onDone={nav.back} /></main></>;
}

const WHOLE = (n: number): Section => ({ i: -1, from: 0, to: n - 1, label: 'the whole piece' });
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function PiecePractice({ embedded, onDone }: { embedded?: boolean; onDone: () => void }) {
  const s = useS(), plan = s.profile.piece, piece = findPiece(plan?.id);
  const [choosing, setChoosing] = useState(false);
  const [run, setRun] = useState<null | { sec: Section; bpm: number; k: number; done?: { accs: number[]; next: number } }>(null);
  // the adaptive tempo inside a loop: one step after each pass, for as long as the tempo is left to the app
  const auto = useRef({ k: -1, bpm: 0 });
  if (choosing || !plan || !piece) return <Chooser current={plan?.id} onPick={(id) => { choosePiece(id); setChoosing(false); setRun(null); }} onCancel={piece ? () => setChoosing(false) : undefined} />;
  const secs = sections(piece, plan.len), w = weakest(plan, secs), n = barCount(piece.passage), next = w ?? WHOLE(n);
  const start = (sec: Section) => setRun({ sec, bpm: plan.bpm, k: (run?.k ?? 0) + 1 });

  if (run) {
    const input = s.profile.settings.input, mode: InputMode = input === 'choice' ? 'screen' : input;
    const a = { kind: 'perform' as const, passage: piece.passage, tempo: run.bpm };
    const q: Question = { prompt: piece.title, answer: a, item: 'piece:' + piece.id, explain: '', kbRange: pieceRange(piece) };
    return (
      <div className="col">
        <div className="row between">
          <div><div className="prompt">{piece.title}</div><div className="small muted">{cap(run.sec.label)} at {run.bpm} bpm</div></div>
          <button className="btn sm ghost" onClick={() => setRun(null)}>Sections</button>
        </div>
        {!run.done && <InputSwitch />}
        <Performer key={run.k} a={a} q={q} mode={mode} scan={0} alongUI along={{ loop: true, from: run.sec.from, to: run.sec.to }} barNo={(i) => barNo(piece, i)}
          onPass={(acc, _k, _tempo, free) => {
            recordPass(run.sec.i, acc);
            if (auto.current.k !== run.k) auto.current = { k: run.k, bpm: run.bpm };
            if (!free) return;
            auto.current.bpm = nextBpm(auto.current.bpm, acc, piece);
            return auto.current.bpm;
          }}
          onFinish={(_, x) => {
            // a loop has kept each pass already; one play-through counts as one pass; Wait for me is untimed, so it moves nothing
            if (x.wait) { setRun({ ...run, done: { accs: [x.pp], next: run.bpm } }); return; }
            const accs = x.passes ?? [Math.min(x.pp, x.rp)]; if (!x.passes) recordPass(run.sec.i, accs[0]);
            const reached = auto.current.k === run.k ? auto.current.bpm : run.bpm;
            setRun({ ...run, done: { accs, next: x.passes ? settleLoop(run.bpm, reached) : finishRun(accs, run.bpm) } });
          }} />
        {run.done && <>
          <div className="small">{run.done.next > run.bpm ? `Good. Next time: ${run.done.next} bpm.` : run.done.next < run.bpm ? `Next time a little slower: ${run.done.next} bpm.` : `Next time: ${run.done.next} bpm.`}</div>
          <div className="row">
            <button className="btn grow" onClick={() => setRun({ sec: run.sec, bpm: run.done!.next, k: run.k + 1 })}><Icon name="replay" size={16} />Again</button>
            <button className="btn primary grow" onClick={embedded ? onDone : () => setRun(null)} autoFocus>{embedded ? 'Next' : 'Done'}</button>
          </div>
        </>}
      </div>
    );
  }
  return (
    <div className="col">
      <div className="card col" style={{ gap: 4 }}>
        <span className="small muted">Your piece</span>
        <b style={{ fontSize: 20 }}>{piece.title}</b>
        <span className="small muted">{piece.by ? `${piece.by} · ` : ''}{n} bars · marked {piece.passage.tempo} bpm · now {plan.bpm} bpm</span>
      </div>
      <button className="btn primary big" onClick={() => start(next)}><Icon name="playtri" size={16} />Practise {next.label} at {plan.bpm} bpm</button>
      <div className="small muted">{w ? (secScore(plan, w.i) == null ? 'Next section to learn.' : 'Your weakest section. Loop it until it feels easy.') : 'Every section is solid. Play it all the way through.'}</div>
      <div className="level-h">Sections</div>
      <div className="col" style={{ gap: 0 }}>
        {secs.map((x) => { const v = secScore(plan, x.i); return (
          <button key={x.i} className="node" onClick={() => start(x)} aria-label={`${cap(x.label)}: ${v == null ? 'not played yet' : pct(v)}${w?.i === x.i ? ', suggested' : ''}`}>
            <span className={'ico' + (v != null && v >= STRONG ? ' ok' : '')} style={v != null && v >= STRONG ? { background: 'var(--go)', color: 'var(--ink)' } : undefined}>{x.i + 1}</span>
            <span className="grow col" style={{ gap: 4 }}><span><b>{cap(x.label)}</b>{w?.i === x.i && <span className="chip accent" style={{ marginLeft: 8 }}>Next</span>}</span><Bar v={v ?? 0} ok={v != null && v >= STRONG} /></span>
            <span className="small muted" style={{ minWidth: 44, textAlign: 'right' }}>{v == null ? '—' : pct(v)}</span>
          </button>); })}
      </div>
      <button className="btn" onClick={() => start(WHOLE(n))}>Play the whole piece</button>
      <div className="col" style={{ gap: 4 }}><span className="small bold">Section length</span>
        <div className="seg" role="group" aria-label="Section length">{([2, 4] as const).map((l) => <button key={l} aria-pressed={plan.len === l} onClick={() => setSectionLen(l)}>{l} bars</button>)}</div>
        <span className="small muted">Changing it starts the section scores again.</span></div>
      <div className="row">
        <button className="btn ghost grow" onClick={() => setChoosing(true)}>Change piece</button>
        {embedded && <button className="btn grow" onClick={onDone}>Done for today</button>}
      </div>
      <div className="small muted">A pass needs {pct(CFG.phrasePass)} of notes right and in time. Good passes raise the tempo a little; poor ones lower it.</div>
    </div>
  );
}
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

function Chooser({ current, onPick, onCancel }: { current?: string; onPick: (id: string) => void; onCancel?: () => void }) {
  const ps = allPieces(), levels = [...new Set(ps.map((p) => p.level))].sort((a, b) => a - b);
  return (
    <div className="col">
      <div><div className="prompt">Choose a piece you are learning</div><div className="small muted">It comes back every day in small sections, a little faster as it gets easier.</div></div>
      {onCancel && <button className="btn ghost" style={{ alignSelf: 'flex-start' }} onClick={onCancel}>Keep the current piece</button>}
      {levels.map((l) => <div key={l}>
        <div className="level-h">Level {l}</div>
        {ps.filter((p) => p.level === l).map((p) => <button key={p.id} className="node" aria-pressed={p.id === current} onClick={() => onPick(p.id)}>
          <span className="grow"><b>{p.title}</b><br /><span className="small muted">{p.by ?? ''}{p.passage.staves.length > 1 ? ' · two hands' : ''}</span></span>
          {p.id === current ? <span className="chip ok">Current</span> : <Icon name="playtri" size={14} />}</button>)}
      </div>)}
    </div>
  );
}
