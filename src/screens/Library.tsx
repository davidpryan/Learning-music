// "Just play": browse the piece library and play any piece at a tempo you choose. Nothing here is scored into
// skills or the adaptive tempo: it is for playing, not for testing.
import { useMemo, useState } from 'react';
import { useNav } from '../nav';
import { get, set, useS } from '../store';
import { LIBRARY, pieceById, STYLE_NAME, HANDS_NAME, Hands, Style } from '../content/library';
import { keyLabel } from '../music';
import { onsets, Passage } from '../passage';
import { Score } from '../notation';
import { stopAll } from '../audio';
import type { Question } from '../exercises';
import { TopBar, Icon, InputSwitch, playPassage } from '../ui/common';
import { Performer } from '../ui/Perform';
import { ImportPiece } from '../ui/ImportPiece';

const LEVEL_NAME: Record<number, string> = { 2: 'Level 2', 4: 'Level 4', 5: 'Level 5', 6: 'Level 6', 7: 'Level 7', 8: 'Level 8' };
const favs = () => get().profile.favPieces ?? [];
function toggleFav(id: string) {
  set((st) => { const f = st.profile.favPieces ?? []; st.profile.favPieces = f.includes(id) ? f.filter((x) => x !== id) : [...f, id]; });
}
const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function Library({ onExit }: { onExit: () => void }) {
  const s = useS(), nav = useNav(), fav = s.profile.favPieces ?? [];
  const [q, setQ] = useState(''), [level, setLevel] = useState(0), [hands, setHands] = useState<'' | Hands>(''), [key, setKey] = useState(''), [style, setStyle] = useState<'' | Style>(''), [onlyFav, setOnlyFav] = useState(false);
  const keys = useMemo(() => [...new Set(LIBRARY.map((p) => p.tags.key))].sort((a, b) => Number(a.endsWith('m')) - Number(b.endsWith('m')) || keyLabel(a).localeCompare(keyLabel(b))), []);
  const styles = useMemo(() => (Object.keys(STYLE_NAME) as Style[]).filter((x) => LIBRARY.some((p) => p.tags.style === x)), []);
  const levels = useMemo(() => [...new Set(LIBRARY.map((p) => p.level))].sort((a, b) => a - b), []);
  const list = useMemo(() => {
    const words = norm(q).split(/\s+/).filter(Boolean);
    return LIBRARY.filter((p) => (!level || p.level === level) && (!hands || p.tags.hands === hands) && (!key || p.tags.key === key) && (!style || p.tags.style === style) && (!onlyFav || fav.includes(p.id))
      && words.every((w) => norm(p.title + ' ' + p.composer).includes(w)))
      .sort((a, b) => a.level - b.level || a.title.localeCompare(b.title));
  }, [q, level, hands, key, style, onlyFav, fav]);
  const any = !!(q || level || hands || key || style || onlyFav);
  const clear = () => { setQ(''); setLevel(0); setHands(''); setKey(''); setStyle(''); setOnlyFav(false); };
  return (
    <>
      <TopBar title="Just play" sub={`${LIBRARY.length} pieces · no scores kept`} onBack={onExit} />
      <main className="main col lib">
        <input type="search" className="lib-search" placeholder="Search titles and composers" aria-label="Search titles and composers" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="lib-filters">
          <label className="field">Level<select value={level} onChange={(e) => setLevel(+e.target.value)}><option value={0}>Any</option>{levels.map((l) => <option key={l} value={l}>{LEVEL_NAME[l] ?? `Level ${l}`}</option>)}</select></label>
          <label className="field">Hands<select value={hands} onChange={(e) => setHands(e.target.value as Hands | '')}><option value="">Any</option>{(Object.keys(HANDS_NAME) as Hands[]).map((h) => <option key={h} value={h}>{HANDS_NAME[h]}</option>)}</select></label>
          <label className="field">Key<select value={key} onChange={(e) => setKey(e.target.value)}><option value="">Any</option>{keys.map((k) => <option key={k} value={k}>{keyLabel(k)}</option>)}</select></label>
          <label className="field">Style<select value={style} onChange={(e) => setStyle(e.target.value as Style | '')}><option value="">Any</option>{styles.map((x) => <option key={x} value={x}>{STYLE_NAME[x]}</option>)}</select></label>
        </div>
        <div className="row wrap" style={{ gap: 8 }}>
          <button className="btn sm" aria-pressed={onlyFav} onClick={() => setOnlyFav(!onlyFav)}><Icon name="star" size={16} />Favourites{fav.length ? ` (${fav.length})` : ''}</button>
          {any && <button className="btn sm ghost" onClick={clear}>Clear</button>}
          <span className="grow" />
          <span className="small muted" role="status" aria-live="polite">{list.length} {list.length === 1 ? 'piece' : 'pieces'}</span>
        </div>
        <section aria-label="Pieces">
          {list.length === 0 && <div className="card line small muted">{onlyFav && !fav.length ? 'Tap the star next to a piece to keep it here.' : 'No pieces match. Try fewer filters.'}</div>}
          {list.map((p) => (
            <div key={p.id} className="lib-row">
              <button className="node grow" onClick={() => nav.go({ n: 'libpiece', id: p.id })}>
                <span className="ico" aria-hidden="true">{p.level}</span>
                <span className="grow" style={{ minWidth: 0 }}><b className="lib-title">{p.title}</b><br />
                  <span className="small muted">{p.composer} · {keyLabel(p.tags.key)} · {p.tags.time} · {HANDS_NAME[p.tags.hands].toLowerCase()}</span></span>
              </button>
              <button className={'iconbtn lib-star' + (fav.includes(p.id) ? ' on' : '')} aria-pressed={fav.includes(p.id)} aria-label={`Favourite ${p.title}`} onClick={() => toggleFav(p.id)}><Icon name="star" size={20} /></button>
            </div>
          ))}
        </section>
        <section>
          <div className="level-h">Your pieces</div>
          <ImportPiece onPlay={(id) => nav.go({ n: 'libpiece', id })} />
        </section>
      </main>
    </>
  );
}

/** A library piece or one of the user's own pieces, as a passage with a title. */
function findPiece(id: string): { title: string; composer?: string; passage: Passage; level?: number; source?: string; licence?: string; notes?: string; key?: string; time?: string } | null {
  const p = pieceById(id);
  if (p) return { title: p.title, composer: p.composer, passage: p.passage, level: p.level, source: p.source, licence: p.licence, notes: p.notes };
  const u = get().userPieces.find((x) => x.id === id);
  if (!u) return null;
  try { return { title: u.title, passage: JSON.parse(u.xml) as Passage }; } catch { return null; }
}
const kbFor = (ms: number[]): [number, number] => { const lo = 12 * Math.floor(Math.min(...ms) / 12); return [lo, Math.max(lo + 12, 12 * Math.ceil(Math.max(...ms) / 12))]; };

export function LibPieceView({ id, onExit }: { id: string; onExit: () => void }) {
  const s = useS(), st = s.profile.settings;
  const piece = useMemo(() => findPiece(id), [id]);
  const [tempo, setTempo] = useState(piece?.passage.tempo ?? 80);
  const [part, setPart] = useState<'both' | 'rh' | 'lh'>('both');
  const [run, setRun] = useState(0), [playing, setPlaying] = useState(false), [done, setDone] = useState(false);
  const fav = (s.profile.favPieces ?? []).includes(id);
  if (!piece) return <><TopBar title="Just play" onBack={onExit} /><main className="main"><p className="muted">This piece is no longer here.</p></main></>;
  const ps = piece.passage, two = ps.staves.length > 1;
  // play one hand: the app plays the other along with you
  const expect: Passage | undefined = two && part !== 'both' ? { ...ps, staves: [ps.staves[part === 'rh' ? 0 : 1]] } : undefined;
  const other: Passage | undefined = two && part !== 'both' ? { ...ps, staves: [ps.staves[part === 'rh' ? 1 : 0]] } : undefined;
  const ms = onsets(expect ?? ps).flatMap((o) => o.midis);
  const q: Question = { prompt: piece.title, answer: { kind: 'perform', passage: ps, expect, tempo, backing: other ? onsets(other).map((o) => ({ t: o.t, d: o.d, midis: o.midis })) : undefined }, item: 'play:' + id, explain: '', kbRange: ms.length ? kbFor(ms) : [60, 72] };
  const mode = st.input === 'choice' ? 'screen' : st.input;
  const unit = ps.time[1] === 8 && ps.time[0] % 3 === 0 ? 1.5 : ps.time[1] === 2 ? 2 : 1;
  const step = (d: number) => setTempo(Math.max(40, Math.min(168, tempo + d)));
  const lowest = ms.length ? Math.min(...ms) : 60;
  return (
    <>
      <TopBar title={piece.title} sub={piece.composer} onBack={() => { stopAll(); if (playing) { setPlaying(false); setDone(false); } else onExit(); }}
        right={pieceById(id) ? <button className={'iconbtn lib-star' + (fav ? ' on' : '')} aria-pressed={fav} aria-label="Favourite" onClick={() => toggleFav(id)}><Icon name="star" size={22} /></button> : undefined} />
      <main className="main col">
        {!playing ? (
          <>
            <div className="row wrap" style={{ gap: 6 }}>
              {piece.level != null && <span className="chip">Level {piece.level}</span>}
              <span className="chip">{keyLabel(ps.key)}</span><span className="chip">{ps.time[0]}/{ps.time[1]}</span>
              <span className="chip">{two ? 'Both hands' : ps.staves[0].clef === 'bass' ? 'Left hand' : 'Right hand'}</span>
            </div>
            <div className="card line col" style={{ gap: 10 }}>
              <div className="row">
                <span className="bold grow">Tempo</span>
                <button className="btn sm" aria-label="Slower" disabled={tempo <= 40} onClick={() => step(-4)}>−</button>
                <span className="chip accent" aria-live="polite" style={{ minWidth: 76, justifyContent: 'center' }}>{tempo} bpm</span>
                <button className="btn sm" aria-label="Faster" disabled={tempo >= 168} onClick={() => step(4)}>+</button>
              </div>
              <input type="range" min={40} max={168} step={2} value={tempo} aria-label="Tempo" onChange={(e) => setTempo(+e.target.value)} />
              {tempo !== ps.tempo && <button className="btn sm ghost" style={{ alignSelf: 'flex-start' }} onClick={() => setTempo(ps.tempo)}>Back to {ps.tempo} bpm</button>}
              {two && <div className="seg sm" role="group" aria-label="Play">
                {(['both', 'rh', 'lh'] as const).map((h) => <button key={h} aria-pressed={part === h} onClick={() => setPart(h)}>{h === 'both' ? 'Both hands' : h === 'rh' ? 'Right hand' : 'Left hand'}</button>)}
              </div>}
              {two && part !== 'both' && <div className="small muted">The app plays the other hand with you.</div>}
            </div>
            <InputSwitch />
            {mode === 'screen' && lowest < 48 && <div className="small muted">Some notes are low for the on-screen keys. A MIDI keyboard works best here.</div>}
            <div className="row">
              <button className="btn grow" onClick={() => { stopAll(); playPassage(ps, tempo * unit); }}><Icon name="playtri" size={14} />Listen</button>
              <button className="btn primary grow" onClick={() => { stopAll(); setDone(false); setRun(run + 1); setPlaying(true); }}><Icon name="playtri" size={16} />Play</button>
            </div>
            <Score spec={{ passage: ps }} scale={st.notationScale} />
            {(piece.source || piece.notes) && (
              <details className="small">
                <summary className="bold">About this piece</summary>
                <div className="col" style={{ gap: 4, marginTop: 6 }}>
                  {piece.notes && <span>{piece.notes}</span>}
                  {piece.licence && <span className="muted">{piece.licence}.</span>}
                  {piece.source && (/^https:/.test(piece.source) ? <a href={piece.source} target="_blank" rel="noopener noreferrer">Source edition</a> : <span className="muted">Source: {piece.source}.</span>)}
                </div>
              </details>
            )}
          </>
        ) : (
          <>
            <Performer key={run} a={q.answer as any} q={q} mode={mode} scan={3} onFinish={() => setDone(true)} />
            {done && (
              <div className="row run-foot plain">
                <button className="btn grow" onClick={() => { stopAll(); setPlaying(false); setDone(false); }}>Change tempo</button>
                <button className="btn primary grow" onClick={() => { stopAll(); setDone(false); setRun(run + 1); }} autoFocus><Icon name="replay" size={16} />Play again</button>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
