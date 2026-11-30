import { useEffect, useState } from 'react';
import { LESSONS, modeTracks, TRACK_NAME, LEVEL_NAME, Track, Lesson } from '../content';
import { useNav } from '../nav';
import { useS } from '../store';
import { lessonStatus, lockReason, skillsOf, trackStats, gateFor, drillFor, SLOW_EX, skipList, skipAhead, sectionList, skipLessons } from '../sched';
import { Icon, Sheet, TopBar, Bar } from '../ui/common';

const ICON: Record<string, string> = { locked: 'lock', available: 'playtri', passed: 'check', mastered: 'star' };
/** True on wide screens, and kept up to date when the window changes size (rotating, or unfolding an iPhone Duo). */
function useWide() {
  const q = '(min-width: 900px)'; const [w, setW] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(q).matches);
  useEffect(() => { if (typeof matchMedia === 'undefined') return; const m = matchMedia(q), h = () => setW(m.matches); h(); m.addEventListener('change', h); return () => m.removeEventListener('change', h); }, []);
  return w;
}
export function Learn() {
  const s = useS(), nav = useNav();
  const TRACKS = modeTracks(s.profile.mode), synth = s.profile.mode === 'synth';
  const [picked, setTrack] = useState<Track>('theory'), [open, setOpen] = useState<Lesson | null>(null), track = TRACKS.includes(picked) ? picked : TRACKS[0];
  const wide = useWide();
  const [skip, setSkip] = useState<Track | null>(null), [to, setTo] = useState<number | null>(null), [sec, setSec] = useState<{ t: Track; lv: number } | null>(null);
  const column = (t: Track) => {
    const ls = LESSONS.filter((l) => l.track === t), levels = [...new Set(ls.map((l) => l.level))], stt = trackStats(s, t);
    return (
      <div key={t} className="grow">
        {wide && TRACKS.length > 1 && <h2>{TRACK_NAME[t]}</h2>}
        <div className="small muted">{stt.passed} of {stt.lessons} lessons · {stt.mastered} of {stt.skills} skills mastered</div>
        <Bar v={stt.passed / stt.lessons} />
        {t !== 'synth' && levels.some((lv) => skipList(s, t, lv).length > 0) && <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => { setSkip(t); setTo(null); }}>Skip ahead…</button>}
        {levels.map((lv) => (
          <div key={lv}>
            <div className="level-h row between"><span>{t === 'synth' ? 'Unit' : 'Level'} {lv} · {LEVEL_NAME[t][lv]}</span>{sectionList(s, t, lv).length > 0 && <button className="btn sm ghost" aria-label={`Skip ${t === 'synth' ? 'unit' : 'level'} ${lv}, ${LEVEL_NAME[t][lv]}`} onClick={() => setSec({ t, lv })}>Skip</button>}</div>
            {ls.filter((l) => l.level === lv).map((l) => {
              const stx = lessonStatus(s, l);
              return <button key={l.id} className={'node ' + stx} onClick={() => setOpen(l)} aria-label={`${l.title}, ${stx}`}><span className="ico"><Icon name={ICON[stx]} size={14} /></span><span className="grow"><span className="small muted">{l.id}</span> {l.title}</span>{(() => { const sk = skillsOf(l.id); if (stx === 'locked' || stx === 'available' || !sk.length) return null; const ok = sk.filter((k) => ['practiced', 'mastered'].includes(s.skills[k.id]?.status ?? '')).length; return <span className={'chip' + (ok === sk.length ? ' ok' : '')} aria-label={`${ok} of ${sk.length} skills practiced`}>{ok}/{sk.length}</span>; })()}</button>;
            })}
          </div>
        ))}
      </div>
    );
  };
  const o = open, ost = o ? lessonStatus(s, o) : 'locked';
  const gate = o && ost === 'locked' ? gateFor(s, o.track) : null, gateDrill = gate && gate.lesson.id === o!.id && gate.todo.length ? drillFor(gate.todo) : null;
  return (
    <>
      <TopBar title="Learn" sub={synth ? '103 synth lessons in 12 units' : `${LESSONS.filter((l) => l.track !== 'synth').length} lessons in four tracks`} />
      <main className="main col" style={wide && TRACKS.length > 1 ? { maxWidth: 1100 } : undefined}>
        {!wide && TRACKS.length > 1 && <div className="seg" role="group" aria-label="Track">{TRACKS.map((t) => <button key={t} aria-pressed={track === t} onClick={() => setTrack(t)}>{TRACK_NAME[t]}</button>)}</div>}
        <div className="row" style={{ alignItems: 'flex-start', gap: 18 }}>{wide && TRACKS.length > 1 ? TRACKS.map(column) : column(track)}</div>
      </main>
      {o && (
        <Sheet title={o.title} onClose={() => setOpen(null)}>
          <div className="col">
            <div className="small muted">{TRACK_NAME[o.track]} · level {o.level} · lesson {o.id} · {o.steps.length} steps</div>
            {ost === 'locked' ? <><div className="feedback bad"><Icon name="lock" /><div className="txt">Locked<span>{lockReason(s, o)}</span></div></div>
              {gateDrill && <button className="btn primary big" onClick={() => { setOpen(null); nav.go({ n: 'run', title: `Unlock level ${o.level}`, sub: `${gate!.ready} of ${gate!.need} skills ready`, items: gateDrill.items, count: gateDrill.count, ctx: 'practice' }); }}>Practise toward the unlock</button>}</>
              : <button className="btn primary big" onClick={() => { setOpen(null); nav.go({ n: 'lesson', id: o.id }); }}>{ost === 'available' ? 'Start lesson' : 'Review lesson'}</button>}
            {ost !== 'passed' && ost !== 'mastered' && <button className="btn ghost" onClick={() => { skipLessons([o.id]); setOpen(null); }}>Skip this lesson (mark as passed, no XP)</button>}
            {skillsOf(o.id).length > 0 && <h3 style={{ marginTop: 6 }}>Skills this lesson unlocks</h3>}
            {skillsOf(o.id).map((k) => {
              const ks = s.skills[k.id], status = ks ? ks.status : 'locked', n = ks?.recent.length ?? 0, acc = n ? Math.round((ks!.recent.filter((r) => r.c).length / n) * 100) : 0;
              return (
                <div key={k.id} className="row card line" style={{ padding: 10 }}>
                  <div className="grow"><b>{k.title}</b><div className="small muted">{status === 'locked' ? 'Pass the lesson to unlock' : `${status} · ${n ? acc + '% of last ' + n : 'not practised yet'}`}</div></div>
                  <button className="btn sm" disabled={!ks} onClick={() => { setOpen(null); nav.go({ n: 'run', title: k.title, sub: 'Skill practice', items: [{ ex: k.ex, preset: k.preset, skillId: k.id }], count: SLOW_EX.includes(k.ex) ? 3 : 10, ctx: 'practice' }); }}>Practise</button>
                  {!SLOW_EX.includes(k.ex) && <button className="btn sm" disabled={!ks} aria-label={`60-second sprint: ${k.title}`} onClick={() => { setOpen(null); nav.go({ n: 'timed', title: k.title, ex: k.ex, preset: k.preset, highKey: 'sprint:' + k.id, skillId: k.id }); }}>Sprint{s.highs['sprint:' + k.id] ? ` · ${s.highs['sprint:' + k.id]}` : ''}</button>}
                </div>
              );
            })}
          </div>
        </Sheet>
      )}
      {sec && (() => { const ls = sectionList(s, sec.t, sec.lv), word = sec.t === 'synth' ? 'unit' : 'level', earlier = LESSONS.some((x) => x.track === sec.t && x.level < sec.lv && !s.lessons[x.id]?.passedAt); return (
        <Sheet title={`Skip ${word} ${sec.lv} · ${LEVEL_NAME[sec.t][sec.lv]}`} onClose={() => setSec(null)}>
          <div className="col">
            <p className="muted small">Marks {ls.length} lesson{ls.length > 1 ? 's' : ''} in this {word} as passed. No XP is given, you can still open them, and their skills still come up for review over the next week.</p>
            {earlier && <p className="small">Earlier {word}s are not finished yet, so later ones stay locked until those are passed or skipped too.</p>}
            <button className="btn primary big" onClick={() => { skipLessons(ls.map((x) => x.id)); setSec(null); }}>Skip this {word}</button>
            <button className="btn ghost" onClick={() => setSec(null)}>Cancel</button>
          </div>
        </Sheet>); })()}
      {skip && (
        <Sheet title={`Skip ahead in ${TRACK_NAME[skip]}`} onClose={() => setSkip(null)}>
          <div className="col">
            <p className="muted small">Already know the earlier material, or lost your progress? Choose where to start. Earlier lessons are marked as passed (you can still open them) and no XP is given. Their skills still come up for review over the next week.</p>
            {[...new Set(LESSONS.filter((x) => x.track === skip).map((x) => x.level))].filter((lv) => skipList(s, skip, lv).length > 0).map((lv) => (
              <button key={lv} className="node" aria-pressed={to === lv} style={to === lv ? { outline: '3px solid var(--hue)' } : undefined} onClick={() => setTo(lv)}><span className="grow"><b>Start at level {lv}</b> · {LEVEL_NAME[skip][lv]}<br /><span className="small muted">Skips {skipList(s, skip, lv).length} lesson{skipList(s, skip, lv).length > 1 ? 's' : ''}</span></span></button>
            ))}
            <button className="btn primary big" disabled={to == null} onClick={() => { skipAhead(skip, to!); setSkip(null); }}>{to == null ? 'Choose a level' : `Skip to level ${to}`}</button>
            <button className="btn ghost" onClick={() => setSkip(null)}>Cancel</button>
          </div>
        </Sheet>
      )}
    </>
  );
}
