// MusicXML reader: .musicxml / .xml and compressed .mxl. Reads one part (both staves of a piano part), keeps one
// voice per staff and folds other voices' notes that start together into chords, and brings across ties, triplets,
// pickups, repeats, dynamics, fingering, articulations, slurs and chord symbols. Anything it cannot show is
// reported in `warnings` in plain words.
import { unzipSync } from 'fflate';
import { Passage, PNote, StaffP } from './passage';
import { Pitch, midi } from './music';
import { parseXml, XEl, kid, kids, txt, numAt, find } from './xml';

export interface XmlPartInfo { id: string; name: string; staves: number; notes: number }
export interface ScoreImport { passage: Passage; parts: XmlPartInfo[]; part: number; title?: string; composer?: string; warnings: string[] }

const KEYS = ['Cb', 'Gb', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F#', 'C#'];
const MINOR = ['Abm', 'Ebm', 'Bbm', 'Fm', 'Cm', 'Gm', 'Dm', 'Am', 'Em', 'Bm', 'F#m', 'C#m', 'G#m', 'D#m', 'A#m'];
/** Positions are rounded to a twelfth of a beat: sixteenths and both kinds of triplet land exactly. */
const GRID = 12;
const q = (beats: number) => Math.round(beats * GRID);
/** Lengths the notation can draw, in grid units. Plain first, longest first; triplet lengths last. */
const PLAIN = [72, 48, 36, 24, 18, 12, 9, 6, 3];
const TUP = [8, 4, 2];
const DYN = new Set(['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff', 'sf', 'sfz', 'fp', 'rf', 'rfz', 'fz', 'sfp']);
const KIND: Record<string, string> = {
  major: '', minor: 'm', augmented: 'aug', diminished: 'dim', dominant: '7', 'major-seventh': 'maj7', 'minor-seventh': 'm7',
  'diminished-seventh': 'dim7', 'augmented-seventh': 'aug7', 'half-diminished': 'm7b5', 'major-sixth': '6', 'minor-sixth': 'm6',
  'dominant-ninth': '9', 'major-ninth': 'maj9', 'minor-ninth': 'm9', 'suspended-fourth': 'sus4', 'suspended-second': 'sus2', power: '5',
};

interface Ev {
  start: number; end: number; staff: number; voice: string; rest: boolean; ps: { p: Pitch; f?: number }[];
  tie?: boolean; tup?: boolean; art?: PNote['art']; ferm?: boolean; slur?: 'start' | 'end';
}
interface RawMeasure { evs: Ev[]; len: number; repStart: boolean; repEnd: boolean; implicit: boolean; number: string }

/** Unpack a compressed .mxl file and return the score's XML text. */
export function unzipMxl(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try { files = unzipSync(bytes); } catch { throw new Error('This .mxl file could not be unpacked.'); }
  let path: string | undefined;
  const cont = files['META-INF/container.xml'];
  if (cont) { try { const r = find(parseXml(decode(cont)), 'rootfile')[0]; path = r?.attrs['full-path']; } catch { /* fall back below */ } }
  if (!path || !files[path]) path = Object.keys(files).find((f) => !f.startsWith('META-INF/') && /\.(musicxml|xml)$/i.test(f));
  if (!path) throw new Error('No score found inside this .mxl file.');
  return decode(files[path]);
}
/** Text from bytes, honouring a UTF-16 byte-order mark. */
export function decode(b: Uint8Array): string {
  if (b[0] === 0xff && b[1] === 0xfe) return new TextDecoder('utf-16le').decode(b);
  if (b[0] === 0xfe && b[1] === 0xff) return new TextDecoder('utf-16be').decode(b);
  return new TextDecoder('utf-8').decode(b);
}
/** Read a file's bytes: a zip (.mxl) or plain MusicXML. */
export function readScoreBytes(bytes: Uint8Array, opts: { part?: number } = {}): ScoreImport {
  const zip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  return readMusicXml(zip ? unzipMxl(bytes) : decode(bytes), opts);
}
/** Kept for older callers: the passage only. */
export function parseMusicXml(xml: string, opts: { part?: number } = {}): Passage { return readMusicXml(xml, opts).passage; }

export function readMusicXml(xml: string, opts: { part?: number } = {}): ScoreImport {
  let doc: XEl;
  try { doc = parseXml(xml); } catch { throw new Error('This file is not valid XML.'); }
  const score = kid(doc, 'score-partwise');
  if (!score) {
    if (kid(doc, 'score-timewise')) throw new Error('This file is in timewise MusicXML. Export it again as standard (partwise) MusicXML.');
    throw new Error('This is not a MusicXML score.');
  }
  const partEls = kids(score, 'part');
  if (!partEls.length) throw new Error('No parts found in this score.');
  const names: Record<string, string> = {};
  for (const sp of find(kid(score, 'part-list') ?? score, 'score-part')) names[sp.attrs.id] = txt(sp, 'part-name') || txt(sp, 'part-abbreviation');
  const parts: XmlPartInfo[] = partEls.map((p, i) => {
    const st = Math.max(1, ...find(p, 'staves').map((e) => parseInt(e.text, 10) || 1), ...find(p, 'staff').map((e) => parseInt(e.text, 10) || 1));
    const notes = find(p, 'note').filter((n) => kid(n, 'pitch')).length;
    return { id: p.attrs.id ?? `P${i + 1}`, name: names[p.attrs.id] || `Part ${i + 1}`, staves: st, notes };
  });
  const first = Math.max(0, parts.findIndex((p) => p.notes > 0));
  const part = opts.part != null && opts.part >= 0 && opts.part < parts.length ? opts.part : first;
  const warnings: string[] = [];
  const passage = readPart(partEls[part], warnings);
  const title = txt(score, 'work/work-title') || txt(score, 'movement-title') || undefined;
  const composer = kids(kid(score, 'identification'), 'creator').find((c) => c.attrs.type === 'composer')?.text.trim() || undefined;
  if (title) passage.title = title;
  return { passage, parts, part, title, composer, warnings };
}

function readPart(partEl: XEl, warnings: string[]): Passage {
  const warn = (w: string) => { if (!warnings.includes(w)) warnings.push(w); };
  let div = 1, key: string | null = null, time: [number, number] | null = null, tempoQ: number | null = null, nStaves = 1;
  const clefs: Record<number, string> = {};
  const raw: RawMeasure[] = [];
  const dyns: { staff: number; at: number; dyn: string }[] = [], syms: { at: number; sym: string }[] = [];
  let absStart = 0, stopAt = -1, oddTuplet = false, grace = false;
  const measEls = kids(partEl, 'measure');
  for (let mi = 0; mi < measEls.length; mi++) {
    const m = measEls[mi];
    const num = m.attrs.number ?? String(mi + 1);
    const ms: RawMeasure = { evs: [], len: 0, repStart: false, repEnd: false, implicit: m.attrs.implicit === 'yes', number: num };
    let cur = 0, max = 0, last: Ev | null = null, timeChanged = false;
    const pos = () => cur / div;
    for (const c of m.kids) {
      if (c.name === 'attributes') {
        div = numAt(c, 'divisions', div) || div;
        nStaves = Math.max(nStaves, numAt(c, 'staves', 1));
        const k = kid(c, 'key');
        if (k && kid(k, 'fifths')) {
          const idx = Math.round(numAt(k, 'fifths', 0)) + 7, minor = txt(k, 'mode') === 'minor';
          const name = (minor ? MINOR : KEYS)[idx] ?? 'C';
          if (key == null) key = name; else if (name !== key) warn(`The key changes in bar ${num}. The notes are right, but only the first key signature is shown.`);
        }
        const t = kid(c, 'time');
        if (t && kid(t, 'beats')) {
          const beats = txt(t, 'beats'), bt = parseInt(txt(t, 'beat-type') || '4', 10);
          const b = beats.includes('+') ? beats.split('+').reduce((a, x) => a + (parseInt(x, 10) || 0), 0) : parseInt(beats, 10);
          const nt: [number, number] = [b || 4, bt || 4];
          if (time == null) time = nt;
          else if (nt[0] * 4 / nt[1] !== time[0] * 4 / time[1] || nt[1] !== time[1]) { timeChanged = true; }
        }
        for (const cl of kids(c, 'clef')) { const n = parseInt(cl.attrs.number ?? '1', 10); if (!clefs[n]) clefs[n] = txt(cl, 'sign'); }
        continue;
      }
      if (timeChanged) break;
      if (c.name === 'backup') { cur = Math.max(0, cur - numAt(c, 'duration', 0)); continue; }
      if (c.name === 'forward') { cur += numAt(c, 'duration', 0); max = Math.max(max, cur); continue; }
      if (c.name === 'barline') {
        const r = kid(c, 'repeat');
        if (r?.attrs.direction === 'forward') ms.repStart = true;
        if (r?.attrs.direction === 'backward') ms.repEnd = true;
        continue;
      }
      if (c.name === 'sound' && c.attrs.tempo && tempoQ == null) { tempoQ = parseFloat(c.attrs.tempo); continue; }
      if (c.name === 'direction') {
        const off = numAt(c, 'offset', 0) / div, staff = numAt(c, 'staff', 1);
        for (const dt of kids(c, 'direction-type')) {
          for (const d of kids(dt, 'dynamics')) for (const x of d.kids) if (DYN.has(x.name)) dyns.push({ staff, at: absStart + pos() + off, dyn: x.name });
          const mt = kid(dt, 'metronome');
          if (mt && tempoQ == null && kid(mt, 'per-minute')) {
            const unit = txt(mt, 'beat-unit'), f = ({ whole: 4, half: 2, quarter: 1, eighth: 0.5, '16th': 0.25 } as Record<string, number>)[unit] ?? 1;
            const v = parseFloat(txt(mt, 'per-minute')); if (v > 0) tempoQ = v * f * (kid(mt, 'beat-unit-dot') ? 1.5 : 1);
          }
        }
        const snd = kid(c, 'sound'); if (snd?.attrs.tempo && tempoQ == null) tempoQ = parseFloat(snd.attrs.tempo);
        continue;
      }
      if (c.name === 'harmony') {
        const r = txt(c, 'root/root-step'); if (!r) continue;
        const alt = numAt(c, 'root/root-alter', 0), kindEl = kid(c, 'kind');
        const kd = kindEl?.attrs.text ?? KIND[txt(kindEl)] ?? '';
        const bass = txt(c, 'bass/bass-step'), balt = numAt(c, 'bass/bass-alter', 0);
        const acc = (a: number) => (a > 0 ? '#'.repeat(a) : 'b'.repeat(-a));
        syms.push({ at: absStart + pos() + numAt(c, 'offset', 0) / div, sym: r + acc(alt) + kd + (bass ? '/' + bass + acc(balt) : '') });
        continue;
      }
      if (c.name !== 'note') continue;
      if (kid(c, 'grace')) { grace = true; continue; }
      const isChord = !!kid(c, 'chord') && last != null;
      const dur = numAt(c, 'duration', 0);
      const staff = numAt(c, 'staff', 1), voice = txt(c, 'voice') || '1';
      const start = isChord ? last!.start : pos();
      const pitchEl = kid(c, 'pitch');
      const rest = !pitchEl || !!kid(c, 'cue');
      const fullBar = kid(c, 'rest')?.attrs.measure === 'yes';
      const notations = kids(c, 'notations');
      const nAll = (name: string) => notations.flatMap((n) => find(n, name));
      const ties = [...kids(c, 'tie'), ...nAll('tied')];
      const tm = kid(c, 'time-modification');
      let tup = false;
      if (tm) { const a = numAt(tm, 'actual-notes', 0), nn = numAt(tm, 'normal-notes', 0); if (a === 3 && nn === 2) tup = true; else if (a && nn && a !== nn) oddTuplet = true; }
      let pitch: { p: Pitch; f?: number } | null = null;
      if (pitchEl) {
        const step = txt(pitchEl, 'step') || 'C';
        const f = nAll('fingering').map((x) => parseInt(x.text, 10)).find((x) => x >= 1 && x <= 5);
        pitch = { p: { l: Math.max(0, 'CDEFGAB'.indexOf(step)), a: Math.round(numAt(pitchEl, 'alter', 0)), o: numAt(pitchEl, 'octave', 4) }, f };
      }
      if (isChord && last && !last.rest && pitch && !rest) {
        last.ps.push(pitch);
        if (ties.some((x) => x.attrs.type === 'start')) last.tie = true;
        continue;
      }
      const ev: Ev = { start, end: start + (fullBar && dur === 0 ? 0 : dur / div), staff, voice, rest, ps: rest || !pitch ? [] : [pitch] };
      if (fullBar) ev.end = Math.max(ev.end, start + dur / div);
      if (!rest) {
        if (ties.some((x) => x.attrs.type === 'start')) ev.tie = true;
        if (tup) ev.tup = true;
        if (nAll('staccato').length || nAll('staccatissimo').length || nAll('spiccato').length) ev.art = 'stacc';
        else if (nAll('accent').length || nAll('strong-accent').length) ev.art = 'accent';
        else if (nAll('tenuto').length) ev.art = 'ten';
        if (nAll('fermata').length) ev.ferm = true;
        const sl = nAll('slur');
        if (sl.some((s) => s.attrs.type === 'start')) ev.slur = 'start'; else if (sl.some((s) => s.attrs.type === 'stop')) ev.slur = 'end';
      } else if (tup) ev.tup = true;
      ms.evs.push(ev); last = ev;
      cur += dur; max = Math.max(max, cur);
    }
    if (timeChanged) { stopAt = mi; break; }
    ms.len = max / div;
    raw.push(ms);
    absStart += ms.len;
  }
  if (!time) time = [4, 4];
  if (key == null) key = 'C';
  if (stopAt > 0) warn(`The time signature changes in bar ${measEls[stopAt].attrs.number ?? stopAt + 1}. Bars 1 to ${stopAt} were imported.`);
  if (oddTuplet) warn('Some tuplets other than triplets were rounded to the nearest plain note lengths.');
  if (grace) warn('Grace notes were left out.');
  if (nStaves > 2) warn(`This part has ${nStaves} staves. The first two were imported.`);
  const S = Math.min(2, nStaves);
  const full = (time[0] * 4) / time[1], fullQ = q(full);

  // Build each staff measure by measure on the grid.
  const out: PNote[][] = Array.from({ length: S }, () => []);
  const abs: number[][] = Array.from({ length: S }, () => []); // each note's start, in beats from the top (after the lead-in)
  let dropped = 0, clipped = false, pickup = 0, at = 0;
  raw.forEach((ms, mi) => {
    let lenQ = q(ms.len);
    // a short first bar is a pickup; a short last bar that balances it stays short
    if (mi === 0 && lenQ > 0 && lenQ < fullQ && raw.length > 1) pickup = lenQ;
    else if (!(mi === raw.length - 1 && pickup && lenQ + pickup === fullQ) && lenQ !== fullQ) { if (lenQ > fullQ) clipped = true; lenQ = fullQ; }
    for (let s = 1; s <= S; s++) {
      const evs = ms.evs.filter((e) => e.staff === s);
      // the voice that carries the most sound in this bar is the one that is read; ties go to the lowest number
      const weight: Record<string, number> = {};
      for (const e of evs) weight[e.voice] = (weight[e.voice] ?? 0) + (e.rest ? 0.001 : e.end - e.start);
      const vs = Object.keys(weight).sort((a, b) => weight[b] - weight[a] || a.localeCompare(b, undefined, { numeric: true }));
      const main = evs.filter((e) => e.voice === vs[0]).map((e) => ({ ...e, ps: [...e.ps], a: q(e.start), b: q(e.end) })).sort((x, y) => x.a - y.a);
      for (const e of evs) {
        if (e.voice === vs[0] || e.rest) continue;
        const a = q(e.start), hit = main.find((x) => x.a === a);
        if (!hit) { dropped++; continue; }
        if (hit.rest) { Object.assign(hit, { ...e, ps: [...e.ps], a, b: q(e.end) }); continue; }
        for (const p of e.ps) if (!hit.ps.some((x) => midi(x.p) === midi(p.p))) hit.ps.push(p);
        if (e.tie) hit.tie = true;
      }
      const list = out[s - 1], starts = abs[s - 1];
      const firstIdx = list.length;
      let t = 0;
      const push = (n: PNote, a: number) => { list.push(n); starts.push(at + a / GRID); };
      for (const e of main) {
        let a = Math.max(e.a, t), b = Math.min(e.b, lenQ);
        if (e.a < t) clipped = clipped || e.b > t;
        if (b <= a) { if (!e.rest && e.b > e.a) dropped++; continue; }
        if (a > t) pushLen(push, t, a - t, { p: [], d: 0, rest: true });
        const ps = e.ps.slice().sort((x, y) => midi(x.p) - midi(y.p));
        const n: PNote = e.rest ? { p: [], d: 0, rest: true } : { p: ps.map((x) => x.p), d: 0 };
        if (!e.rest) {
          if (e.tie) n.tie = true;
          if (e.art) n.art = e.art;
          if (e.ferm) n.ferm = true;
          if (e.slur) n.slur = e.slur;
          if (ps.every((x) => x.f)) n.fing = ps.map((x) => x.f!);
        }
        pushLen(push, a, b - a, n, !!e.tup);
        t = b;
      }
      if (t < lenQ) pushLen(push, t, lenQ - t, { p: [], d: 0, rest: true });
      if (list.length > firstIdx) {
        if (ms.repStart) list[firstIdx].repStart = true;
        if (ms.repEnd) list[list.length - 1].repEnd = true;
      }
    }
    at += lenQ / GRID;
  });
  if (dropped) warn(`${dropped} note${dropped > 1 ? 's' : ''} in a second voice could not be shown and ${dropped > 1 ? 'were' : 'was'} left out.`);
  if (clipped) warn('Some bars were longer than the time signature and were cut to fit.');
  // dynamics and chord symbols go on the first note at or after where they were written
  const attach = (s: number, when: number, f: (n: PNote) => void) => {
    const list = out[s], st = abs[s]; if (!list) return;
    for (let i = 0; i < list.length; i++) if (!list[i].rest && st[i] >= when - 1e-6) { f(list[i]); return; }
  };
  for (const d of dyns) attach(Math.min(S, d.staff) - 1, d.at, (n) => { if (!n.dyn) n.dyn = d.dyn; });
  for (const c of syms) attach(0, c.at, (n) => { if (!n.sym) n.sym = c.sym; });
  if (pickup) for (const list of out) { const lead: PNote[] = []; pushLen((n) => lead.push({ ...n, hidden: true }), 0, fullQ - pickup, { p: [], d: 0, rest: true }); list.unshift(...lead); }

  const staves: StaffP[] = [];
  out.forEach((notes, i) => {
    const sounding = notes.filter((n) => !n.rest);
    if (!sounding.length && S > 1 && i > 0) { staves.push({ clef: 'bass', notes }); return; }
    const sign = clefs[i + 1];
    const avg = sounding.reduce((a, n) => a + midi(n.p[0]), 0) / (sounding.length || 1);
    staves.push({ clef: sign === 'F' ? 'bass' : sign === 'G' ? 'treble' : avg < 57 ? 'bass' : 'treble', notes });
  });
  if (!staves.length || !staves.some((s) => s.notes.some((n) => !n.rest))) throw new Error('No notes found in this part.');
  const unit = time[1] === 8 && time[0] % 3 === 0 ? 1.5 : time[1] === 2 ? 2 : 1;
  const tempo = Math.max(40, Math.min(168, Math.round((tempoQ ?? 80 * unit) / unit)));
  return { key, time, tempo, staves };
}

/** Add a note of `len` grid units, split into tied lengths the notation can draw. */
function pushLen(push: (n: PNote, at: number) => void, at: number, len: number, n: PNote, tup = false) {
  const parts: { u: number; tup: boolean }[] = [];
  let left = len;
  // a triplet note keeps its triplet length when it has one
  if (tup && TUP.includes(left)) { parts.push({ u: left, tup: true }); left = 0; }
  else if (PLAIN.includes(left)) { parts.push({ u: left, tup: false }); left = 0; }
  while (left > 0) {
    const u = PLAIN.find((x) => x <= left && (at + (len - left)) % Math.min(x, 12) === 0) ?? PLAIN.find((x) => x <= left) ?? TUP.find((x) => x <= left);
    if (!u) break; // less than a 32nd-triplet: dropped
    parts.push({ u, tup: !PLAIN.includes(u) }); left -= u;
  }
  parts.forEach((pt, i) => {
    const lastPart = i === parts.length - 1;
    const x: PNote = i === 0 ? { ...n } : n.rest ? { p: [], d: 0, rest: true } : { p: n.p, d: 0 };
    x.d = pt.u / GRID;
    if (pt.tup) x.tup = true; else delete x.tup;
    if (!n.rest) { if (!lastPart || n.tie) x.tie = true; else delete x.tie; }
    if (n.slur === 'end') { if (lastPart) x.slur = 'end'; else delete x.slur; }
    push(x, at + parts.slice(0, i).reduce((a, p) => a + p.u, 0));
  });
}
