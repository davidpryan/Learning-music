// Passage -> engraved SVG via VexFlow.
import { useEffect, useRef, useState } from 'react';
import type { Stave, StaveNote, Voice, Beam, Tuplet } from 'vexflow/bravura';
import { get } from './store';
import { Passage, PNote, barLen, measures, describe } from './passage';
import { key, vfKey, midi } from './music';

// VexFlow is a large download of its own: it is fetched as the app starts (main.tsx), after the first screen is up,
// and anything drawn before it arrives waits for it. drawScore and drawStave need it loaded (await loadNotation()).
type VF = typeof import('vexflow/bravura');
let vf: VF | null = null, vfLoading: Promise<VF> | null = null;
export const loadNotation = (): Promise<VF> => (vfLoading ??= import('vexflow/bravura').then((m) => (vf = m)).catch((e) => { vfLoading = null; throw e; }));
export const notationReady = () => vf != null;
const need = (): VF => { if (!vf) throw new Error('notation not loaded yet'); return vf; };

export interface ScoreSpec { passage: Passage; colors?: Record<string, string>; showTime?: boolean; perLine?: number; fingering?: boolean }
export interface Box { x: number; y: number; w: number; h: number }

const DUR: [number, string, number][] = [[4, 'w', 0], [3, 'h', 1], [2, 'h', 0], [1.5, 'q', 1], [1, 'q', 0], [0.75, '8', 1], [0.5, '8', 0], [0.25, '16', 0], [6, 'w', 1], [1 / 3, '8', 0], [2 / 3, 'q', 0], [1 / 6, '16', 0]];
const vfDur = (d: number) => DUR.find((x) => Math.abs(x[0] - d) < 1e-6) ?? DUR[4];

export function drawScore(el: HTMLElement, spec: ScoreSpec, scale = 1): Box[] {
  const { Renderer, Stave, StaveNote, GhostNote, Voice, Formatter, Accidental, Beam, StaveConnector, Dot, StaveTie, Annotation, Fraction, FretHandFinger, Articulation, Modifier, Curve, Tuplet } = need();
  el.innerHTML = '';
  const ps = spec.passage, k = key(ps.key), nS = ps.staves.length;
  const W = Math.max(260, (el.clientWidth || 340)) / scale;
  const len = ps.free ? 1e9 : barLen(ps.time);
  const ms = ps.staves.map((st) => measures(st.notes, len));
  const nM = Math.max(...ms.map((m) => m.length));
  const perLine = ps.free ? 1 : spec.perLine ?? (W < 520 ? 2 : 4);
  const lines = Math.ceil(nM / perLine);
  const staffGap = 92, sysH = nS * staffGap + 28;
  const renderer = new Renderer(el as HTMLDivElement, Renderer.Backends.SVG);
  renderer.resize(W * scale, (lines * sysH + 14) * scale);
  const ctx = renderer.getContext(); ctx.scale(scale, scale);
  const showTime = spec.showTime ?? !ps.free;
  const boxes: Box[] = [];
  const beamGroups = ps.time[1] === 8 ? [new Fraction(3, 8)] : undefined;
  let showFing = spec.fingering ?? true; try { showFing = showFing && get().profile.settings.showFingering !== false; } catch { /* store not ready */ }
  let slurFrom: { sn: StaveNote; line: number } | null = null;

  for (let line = 0; line < lines; line++) {
    const first = line * perLine, count = Math.min(perLine, nM - first);
    const extra = 38 + Math.abs(k.acc) * 11 + (line === 0 && showTime ? 26 : 0);
    let mw = (W - 12 - extra) / (lines > 1 ? perLine : count);
    let x = 6;
    if (ps.free) {
      const n = ps.staves[0].notes.length;
      const want = Math.min(W - 12, extra + 46 + n * 52);
      mw = want - extra; x = (W - want) / 2;
    }
    const y0 = 8 + line * sysH;
    for (let m = first; m < first + count; m++) {
      const w = mw + (m === first ? extra : 0);
      const staves: Stave[] = [], voices: Voice[] = [], drawLater: (() => void)[] = [];
      for (let s = 0; s < nS; s++) {
        const st = ps.staves[s];
        const stave = new Stave(x, y0 + s * staffGap, w);
        if (m === first) {
          stave.addClef(st.clef);
          if (k.acc !== 0 && st.clef !== 'percussion') stave.addKeySignature(ps.key);
          if (line === 0 && showTime) stave.addTimeSignature(`${ps.time[0]}/${ps.time[1]}`);
        }
        if (m === nM - 1 && !ps.free) stave.setEndBarType(3 /* END */);
        const cellsHere = ms[s][m] ?? [];
        if (cellsHere.some((c) => c.n.repStart)) stave.setBegBarType(4 /* REPEAT_BEGIN */);
        if (cellsHere.some((c) => c.n.repEnd)) stave.setEndBarType(5 /* REPEAT_END */);
        stave.setContext(ctx).draw();
        staves.push(stave);
        const cells = ms[s][m] ?? [];
        if (!cells.length) continue;
        const notes = cells.map(({ n, i }) => {
          const [, dur, dots] = vfDur(n.d);
          const perc = st.clef === 'percussion';
          // the unseen lead-in of a pickup bar: keeps its time, draws nothing
          if (n.hidden) return { sn: new GhostNote({ duration: dur + (dots ? 'd' : '') }) as unknown as StaveNote, n };
          const sn = new StaveNote({
            clef: perc ? 'treble' : st.clef,
            keys: n.rest ? [st.clef === 'bass' ? 'd/3' : 'b/4'] : perc ? ['b/4'] : [...n.p].sort((a, b) => midi(a) - midi(b)).map(vfKey),
            duration: dur + (dots ? 'd' : '') + (n.rest ? 'r' : ''),
            auto_stem: !perc, ...(perc ? { stem_direction: 1 } : {}),
          });
          if (dots) Dot.buildAndAttach([sn], { all: true });
          if (m === 0 && s === 0 && i === cells[0].i && ps.swing) sn.addModifier(new Annotation('Swing').setFont('Arial', 12, 'bold').setVerticalJustification(Annotation.VerticalJustify.TOP));
          if (n.sym) sn.addModifier(new Annotation(n.sym).setFont('Arial', 12, 'bold').setVerticalJustification(Annotation.VerticalJustify.TOP));
          if (!n.rest && !perc) {
            // fingering above the treble staff, below the bass; one number per note of a chord, lowest note first
            if (showFing && n.fing) n.fing.slice(0, n.p.length).forEach((f, j) => sn.addModifier(new FretHandFinger(String(f)).setPosition(st.clef === 'bass' ? Modifier.Position.BELOW : Modifier.Position.ABOVE), j));
            if (n.dyn) sn.addModifier(new Annotation(n.dyn).setFont('Times New Roman', 14, 'bold italic').setVerticalJustification(Annotation.VerticalJustify.BOTTOM));
            if (n.art) sn.addModifier(new Articulation(n.art === 'stacc' ? 'a.' : n.art === 'accent' ? 'a>' : 'a-').setPosition(st.clef === 'bass' ? Modifier.Position.BELOW : Modifier.Position.ABOVE));
            if (n.ferm) sn.addModifier(new Articulation('a@a').setPosition(Modifier.Position.ABOVE));
          }
          const c = spec.colors?.[`${s}:${i}`];
          if (c) sn.setStyle({ fillStyle: c, strokeStyle: c });
          return { sn, n };
        });
        // triplets (made before the voice, so their shortened lengths are counted): each run of three triplet notes gets a bracket with a 3 (eighth triplets are also beamed together)
        const tuplets: Tuplet[] = [], tupBeams: Beam[] = [];
        for (let j = 0; j < notes.length;) {
          if (!notes[j].n.tup) { j++; continue; }
          const grp: StaveNote[] = []; let sum = 0;
          while (j < notes.length && notes[j].n.tup && sum < (notes[j].n.d > 0.5 ? 2 : 1) - 1e-6) { grp.push(notes[j].sn); sum += notes[j].n.d; j++; }
          const src = notes.slice(j - grp.length, j).map((x) => x.n);
          if (grp.length >= 2) { tuplets.push(new Tuplet(grp, { num_notes: 3, notes_occupied: 2 })); if (src.every((x) => x.d < 0.5 && !x.rest)) tupBeams.push(new Beam(grp)); }
        }
        const voice = new Voice({ num_beats: ps.time[0], beat_value: ps.time[1] }).setStrict(false);
        voice.addTickables(notes.map((x) => x.sn));
        if (st.clef !== 'percussion') Accidental.applyAccidentals([voice], ps.key);
        voices.push(voice);
        const plain = notes.filter((x) => !x.n.tup).map((x) => x.sn);
        const beams = [...Beam.generateBeams(plain, beamGroups ? { groups: beamGroups } : undefined), ...tupBeams];
        drawLater.push(() => {
          voice.draw(ctx, stave);
          beams.forEach((b) => b.setContext(ctx).draw());
          tuplets.forEach((tp) => tp.setContext(ctx).draw());
          notes.forEach((x, j) => {
            if (x.n.tie && notes[j + 1] && !notes[j + 1].n.rest && !x.n.hidden)
              new StaveTie({ first_note: x.sn, last_note: notes[j + 1].sn, first_indices: [0], last_indices: [0] }).setContext(ctx).draw();
            // a slur within one line of music
            if (x.n.slur === 'start') slurFrom = { sn: x.sn, line };
            if (x.n.slur === 'end' && slurFrom && slurFrom.line === line) { new Curve(slurFrom.sn, x.sn, { cps: [{ x: 0, y: 12 }, { x: 0, y: 12 }] }).setContext(ctx).draw(); slurFrom = null; }
          });
        });
      }
      if (nS > 1) {
        const sx = Math.max(...staves.map((s) => s.getNoteStartX()));
        staves.forEach((s) => s.setNoteStartX(sx));
        if (m === first) new StaveConnector(staves[0], staves[nS - 1]).setType('brace').setContext(ctx).draw();
        new StaveConnector(staves[0], staves[nS - 1]).setType(m === first ? 'singleLeft' : 'singleLeft').setContext(ctx).draw();
        new StaveConnector(staves[0], staves[nS - 1]).setType('singleRight').setContext(ctx).draw();
      }
      if (voices.length) {
        const f = new Formatter();
        voices.forEach((v) => f.joinVoices([v]));
        f.format(voices, Math.max(40, staves[0].getNoteEndX() - staves[0].getNoteStartX() - 12));
        drawLater.forEach((d) => d());
      }
      boxes.push({ x: x * scale, y: (y0 + 30) * scale, w: w * scale, h: (nS * staffGap - 10) * scale });
      x += w;
    }
  }
  return boxes;
}

/** A bare full-width stave (used by Staff Runner). Top line is at y = 48, lines are 10 px apart. */
export function drawStave(el: HTMLElement, clef: 'treble' | 'bass', width: number, height = 150) {
  if (!vf) { loadNotation().then(() => { if (el.isConnected) drawStave(el, clef, width, height); }, () => {}); return; }
  const { Renderer, Stave } = vf;
  el.innerHTML = '';
  const r = new Renderer(el as HTMLDivElement, Renderer.Backends.SVG); r.resize(width, height);
  const ctx = r.getContext(); new Stave(4, 8, width - 8).addClef(clef).setContext(ctx).draw();
}

/** Engraved passage. `cursor` highlights one measure (the reading cursor). */
export function Score({ spec, cursor, scale = 1, hide }: { spec: ScoreSpec; cursor?: number | null; scale?: number; hide?: number[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [err, setErr] = useState(false);
  const sig = JSON.stringify(spec);
  useEffect(() => {
    const el = ref.current!; let lastW = -1, live = true;
    const draw = () => {
      if (!vf) { loadNotation().then(() => { if (live) draw(); }, () => { if (live) setErr(true); }); return; }
      if (el.clientWidth === lastW) return; lastW = el.clientWidth;
      try { setBoxes(drawScore(el, spec, scale)); setErr(false); } catch (e) { console.error('notation', e); setErr(true); }
    };
    draw();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(draw) : null;
    ro?.observe(el);
    return () => { live = false; ro?.disconnect(); };
  }, [sig, scale]);
  const b = cursor != null ? boxes[cursor] : null;
  return (
    <div className="score" role="img" aria-label={'Music notation. ' + describe(spec.passage)}>
      {b && <div className="score-cursor" style={{ left: b.x, top: b.y, width: b.w, height: b.h }} />}
      {hide?.map((i) => boxes[i] && <div key={i} className="score-hide" aria-hidden="true" style={{ left: boxes[i].x + 2, top: boxes[i].y - 26, width: boxes[i].w - 2, height: boxes[i].h + 34 }} />)}
      <div ref={ref} className="score-svg" />
      {err && <div className="muted small">Notation could not be drawn. {describe(spec.passage)}</div>}
    </div>
  );
}
export type { PNote };
