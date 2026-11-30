// Import a MusicXML file (.musicxml, .xml or compressed .mxl) as one of "your pieces". If the score has several
// parts, the user picks one; a piano part comes in on both staves.
import { useRef, useState } from 'react';
import type { ScoreImport } from '../musicxml';
import { set, useS } from '../store';
import { Icon, Sheet } from './common';

const ACCEPT = '.musicxml,.xml,.mxl,application/vnd.recordare.musicxml,application/vnd.recordare.musicxml+xml,application/xml,text/xml';
// The reader (and the unzipper for .mxl) downloads only when a file is opened.
const reader = () => import('../musicxml');
const stem = (name: string) => name.replace(/\.(musicxml|xml|mxl)$/i, '');

export function ImportPiece({ onPlay }: { onPlay: (id: string, title: string) => void }) {
  const s = useS();
  const file = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ text: string; warn: string[] } | null>(null);
  const [pick, setPick] = useState<{ bytes: Uint8Array; name: string; r: ScoreImport; part: number } | null>(null);
  const save = (r: ScoreImport, name: string) => {
    const id = 'user-' + Date.now(), title = r.title?.trim() || stem(name);
    set((st) => { st.userPieces.push({ id, title, xml: JSON.stringify(r.passage) }); });
    setMsg({ text: `Imported "${title}"${r.parts.length > 1 ? `, part: ${r.parts[r.part].name}` : ''}.`, warn: r.warnings });
  };
  const open = async (f: File) => {
    setMsg(null);
    try {
      const { readScoreBytes } = await reader();
      const bytes = new Uint8Array(await f.arrayBuffer()), r = readScoreBytes(bytes);
      if (r.parts.length > 1) setPick({ bytes, name: f.name, r, part: r.part });
      else save(r, f.name);
    } catch (e: any) { setMsg({ text: e?.message || 'Could not read that file.', warn: [] }); }
  };
  const choose = async () => {
    if (!pick) return;
    try { const { readScoreBytes } = await reader(); save(readScoreBytes(pick.bytes, { part: pick.part }), pick.name); }
    catch (e: any) { setMsg({ text: e?.message || 'Could not read that part.', warn: [] }); }
    setPick(null);
  };
  return (
    <div className="col" style={{ gap: 6 }}>
      <p className="small muted" style={{ margin: 0 }}>Import a MusicXML file (.musicxml, .xml or .mxl). It stays on this device.</p>
      <input ref={file} type="file" accept={ACCEPT} style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; if (f) open(f); e.target.value = ''; }} />
      <button className="btn" style={{ alignSelf: 'flex-start' }} onClick={() => file.current?.click()}>Import MusicXML</button>
      {msg && <div className="small" role="status">{msg.text}{msg.warn.length > 0 && <ul className="muted" style={{ margin: '4px 0 0', paddingLeft: 18 }}>{msg.warn.map((w) => <li key={w}>{w}</li>)}</ul>}</div>}
      {s.userPieces.map((u) => (
        <div key={u.id} className="row card line" style={{ padding: 10 }}>
          <b className="grow" style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{u.title}</b>
          <button className="btn sm" onClick={() => onPlay(u.id, u.title)}>Play</button>
          <button className="iconbtn" aria-label={`Delete ${u.title}`} onClick={() => set((st) => { st.userPieces = st.userPieces.filter((x) => x.id !== u.id); })}><Icon name="x" size={18} /></button>
        </div>
      ))}
      {pick && (
        <Sheet title="Which part?" onClose={() => setPick(null)}>
          <div className="col">
            <p className="small muted" style={{ margin: 0 }}>{stem(pick.name)} has {pick.r.parts.length} parts. Pick one to read.</p>
            <div className="col" role="radiogroup" aria-label="Part" style={{ gap: 4 }}>
              {pick.r.parts.map((p, i) => (
                <label key={p.id + i} className="row card line" style={{ padding: 10, cursor: 'pointer' }}>
                  <input type="radio" name="part" checked={pick.part === i} onChange={() => setPick({ ...pick, part: i })} />
                  <span className="grow"><b>{p.name}</b><br /><span className="small muted">{p.staves > 1 ? `${p.staves} staves` : '1 staff'} · {p.notes} {p.notes === 1 ? "note" : "notes"}</span></span>
                </label>
              ))}
            </div>
            <button className="btn primary big" disabled={!pick.r.parts[pick.part]?.notes} onClick={choose}>Import this part</button>
          </div>
        </Sheet>
      )}
    </div>
  );
}
