import { describe, it, expect } from 'vitest';
import { zipSync, strToU8 } from 'fflate';
import { readMusicXml, readScoreBytes, parseMusicXml, unzipMxl } from '../src/musicxml';
import { parseXml, find } from '../src/xml';
import { totalBeats, onsets, barLen, measures } from '../src/passage';
import { midi } from '../src/music';

// Small builders so each test reads like the score it describes.
const pitch = (s: string) => { const m = /^([A-G])(#|b)?(\d)$/.exec(s)!; return `<pitch><step>${m[1]}</step>${m[2] ? `<alter>${m[2] === '#' ? 1 : -1}</alter>` : ''}<octave>${m[3]}</octave></pitch>`; };
const N = (p: string, dur: number, o: { voice?: number; staff?: number; chord?: boolean; extra?: string; notations?: string; tm?: [number, number]; tie?: 'start' | 'stop' } = {}) =>
  `<note>${o.chord ? '<chord/>' : ''}${p === 'r' ? '<rest/>' : pitch(p)}<duration>${dur}</duration>${o.tie ? `<tie type="${o.tie}"/>` : ''}${o.voice ? `<voice>${o.voice}</voice>` : ''}${o.tm ? `<time-modification><actual-notes>${o.tm[0]}</actual-notes><normal-notes>${o.tm[1]}</normal-notes></time-modification>` : ''}${o.staff ? `<staff>${o.staff}</staff>` : ''}${o.extra ?? ''}${o.notations ? `<notations>${o.notations}</notations>` : ''}</note>`;
const attrs = (div: number, fifths = 0, time: [number, number] = [4, 4], extra = '') => `<attributes><divisions>${div}</divisions><key><fifths>${fifths}</fifths></key><time><beats>${time[0]}</beats><beat-type>${time[1]}</beat-type></time>${extra}</attributes>`;
const score = (parts: { name: string; measures: string[] }[], head = '') => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="3.1">${head}<part-list>${parts.map((p, i) => `<score-part id="P${i + 1}"><part-name>${p.name}</part-name></score-part>`).join('')}</part-list>
${parts.map((p, i) => `<part id="P${i + 1}">${p.measures.map((m, j) => `<measure number="${j + 1}">${m}</measure>`).join('')}</part>`).join('')}</score-partwise>`;
const durs = (ns: { d: number }[]) => ns.map((n) => +n.d.toFixed(4));

describe('xml reader', () => {
  it('reads elements, attributes, entities, comments and CDATA', () => {
    const d = parseXml('<?xml version="1.0"?><!-- c --><a x="1 &amp; 2"><b>T&lt;1&gt;</b><b/><![CDATA[<raw>]]></a>');
    const a = d.kids[0];
    expect(a.name).toBe('a'); expect(a.attrs.x).toBe('1 & 2'); expect(a.kids.length).toBe(2); expect(a.kids[0].text).toBe('T<1>'); expect(a.text).toContain('<raw>');
    expect(find(d, 'b').length).toBe(2);
  });
});

describe('MusicXML import', () => {
  it('reads pitches, rests, chords, key and time (one voice)', () => {
    const p = parseMusicXml(score([{ name: 'Flute', measures: [attrs(2, 1, [3, 4]) + N('G4', 2) + N('B4', 2, { chord: true }) + N('A4', 1) + N('B4', 1) + N('r', 2)] }]));
    expect(p.key).toBe('G'); expect(p.time).toEqual([3, 4]);
    const n = p.staves[0].notes;
    expect(n[0].p.length).toBe(2); expect(durs(n)).toEqual([1, 0.5, 0.5, 1]); expect(n[3].rest).toBe(true);
  });

  it('keeps voice 1 and folds a second voice into chords where they start together', () => {
    // voice 1: four quarters; voice 2 (after <backup>): two halves underneath
    const m = attrs(1) + N('E5', 1, { voice: 1 }) + N('F5', 1, { voice: 1 }) + N('G5', 1, { voice: 1 }) + N('A5', 1, { voice: 1 }) + '<backup><duration>4</duration></backup>' + N('C5', 2, { voice: 2 }) + N('D5', 2, { voice: 2 });
    const r = readMusicXml(score([{ name: 'Piano', measures: [m] }]));
    const n = r.passage.staves[0].notes;
    expect(n.length).toBe(4); expect(totalBeats(n)).toBe(4);
    expect(n[0].p.map(midi)).toEqual([72, 76]); expect(n[2].p.map(midi)).toEqual([74, 79]); expect(n[1].p.length).toBe(1);
    expect(r.warnings).toEqual([]);
  });

  it('reports second-voice notes it had to leave out, and handles <forward>', () => {
    const m = attrs(2) + N('C5', 8, { voice: 1 }) + '<backup><duration>8</duration></backup><forward><duration>1</duration></forward>' + N('E4', 1, { voice: 2 }) + N('G4', 6, { voice: 2 });
    const r = readMusicXml(score([{ name: 'P', measures: [m] }]));
    expect(r.passage.staves[0].notes.length).toBe(1);
    expect(r.warnings.join(' ')).toMatch(/2 notes in a second voice/);
  });

  it('uses the busier voice when voice 1 only has rests in a bar', () => {
    const m = attrs(1) + N('r', 4, { voice: 1 }) + '<backup><duration>4</duration></backup>' + N('C4', 2, { voice: 2 }) + N('G4', 2, { voice: 2 });
    const n = parseMusicXml(score([{ name: 'P', measures: [m] }])).staves[0].notes;
    expect(n.map((x) => x.rest ?? false)).toEqual([false, false]); expect(durs(n)).toEqual([2, 2]);
  });

  it('reads a two-staff piano part into treble and bass', () => {
    const m = attrs(1, 0, [4, 4], '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>')
      + N('C5', 2, { staff: 1, voice: 1 }) + N('D5', 2, { staff: 1, voice: 1 }) + '<backup><duration>4</duration></backup>' + N('C3', 4, { staff: 2, voice: 5 }) + N('G3', 4, { staff: 2, voice: 5, chord: true });
    const r = readMusicXml(score([{ name: 'Piano', measures: [m, attrs(1) .replace(/<attributes>.*<\/attributes>/, '') + N('E5', 4, { staff: 1 }) + '<backup><duration>4</duration></backup>' + N('r', 4, { staff: 2 })] }]));
    const [rh, lh] = r.passage.staves;
    expect(rh.clef).toBe('treble'); expect(lh.clef).toBe('bass');
    expect(totalBeats(rh.notes)).toBe(8); expect(totalBeats(lh.notes)).toBe(8);
    expect(lh.notes[0].p.map(midi)).toEqual([48, 55]); expect(r.parts[0].staves).toBe(2);
  });

  it('lists parts and imports the one asked for', () => {
    const xml = score([{ name: 'Voice', measures: [attrs(1) + N('E5', 4)] }, { name: 'Cello', measures: [attrs(1) + N('C3', 4, { extra: '' })] }]);
    const a = readMusicXml(xml), b = readMusicXml(xml, { part: 1 });
    expect(a.parts.map((p) => p.name)).toEqual(['Voice', 'Cello']); expect(a.part).toBe(0);
    expect(midi(a.passage.staves[0].notes[0].p[0])).toBe(76);
    expect(b.part).toBe(1); expect(midi(b.passage.staves[0].notes[0].p[0])).toBe(48); expect(b.passage.staves[0].clef).toBe('bass');
  });

  it('defaults to the first part that has notes', () => {
    const xml = score([{ name: 'Empty', measures: [attrs(1) + N('r', 4)] }, { name: 'Tune', measures: [attrs(1) + N('G4', 4)] }]);
    expect(readMusicXml(xml).part).toBe(1);
  });

  it('turns 3:2 tuplets into triplet lengths that fill the beat', () => {
    const m = attrs(3) + N('C5', 1, { tm: [3, 2] }) + N('D5', 1, { tm: [3, 2] }) + N('E5', 1, { tm: [3, 2] }) + N('F5', 3) + N('G5', 6);
    const n = parseMusicXml(score([{ name: 'P', measures: [m] }])).staves[0].notes;
    expect(n.slice(0, 3).every((x) => x.tup)).toBe(true); expect(n[0].d).toBeCloseTo(1 / 3, 9); expect(totalBeats(n)).toBeCloseTo(4, 9); expect(n[3].tup).toBeUndefined();
  });

  it('keeps ties, and splits lengths the notation cannot draw into tied notes', () => {
    const m1 = attrs(4) + N('C5', 12) + N('D5', 4, { tie: 'start' });
    const m2 = N('D5', 4, { tie: 'stop' }) + N('E5', 10) + N('r', 2);
    const p = parseMusicXml(score([{ name: 'P', measures: [m1, m2] }]));
    const n = p.staves[0].notes;
    expect(n[1].tie).toBe(true); expect(n[2].tie).toBeUndefined();
    // 2.5 beats becomes a half tied to an eighth
    expect(durs(n.slice(3, 5))).toEqual([2, 0.5]); expect(n[3].tie).toBe(true); expect(n[4].tie).toBeUndefined();
    expect(onsets(p).length).toBe(3);
  });

  it('turns a short first bar into a hidden lead-in, and leaves a matching short last bar alone', () => {
    const p = parseMusicXml(score([{ name: 'P', measures: [attrs(1, 0, [3, 4]) + N('G4', 1), N('C5', 3), N('B4', 2)] }]));
    const n = p.staves[0].notes;
    expect(n[0].hidden).toBe(true); expect(n[0].d).toBe(2); expect(n.filter((x) => x.hidden).length).toBe(1);
    expect(totalBeats(n)).toBe(8);
    const ms = measures(n, barLen(p.time)); expect(ms.length).toBe(3); expect(ms[2].reduce((a, x) => a + x.n.d, 0)).toBe(2);
  });

  it('pads a short bar in the middle with a rest', () => {
    const n = parseMusicXml(score([{ name: 'P', measures: [attrs(1) + N('C5', 4), N('D5', 2), N('E5', 4)] }])).staves[0].notes;
    expect(durs(n)).toEqual([4, 2, 2, 4]); expect(n[2].rest).toBe(true);
  });

  it('keeps the first key and warns when it changes', () => {
    const r = readMusicXml(score([{ name: 'P', measures: [attrs(1, 2) + N('D5', 4), '<attributes><key><fifths>-1</fifths></key></attributes>' + N('F5', 4)] }]));
    expect(r.passage.key).toBe('D'); expect(r.passage.staves[0].notes.length).toBe(2); expect(r.warnings.join(' ')).toMatch(/key changes in bar 2/);
  });

  it('stops at a time-signature change and says so', () => {
    const r = readMusicXml(score([{ name: 'P', measures: [attrs(1) + N('C5', 4), N('D5', 4), '<attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>' + N('E5', 3)] }]));
    expect(totalBeats(r.passage.staves[0].notes)).toBe(8); expect(r.warnings.join(' ')).toMatch(/time signature changes in bar 3\. Bars 1 to 2/);
  });

  it('reads minor keys, dynamics, fingering, staccato, accents, fermatas, slurs and repeats', () => {
    const m1 = attrs(1, 0, [4, 4]).replace('<fifths>0</fifths>', '<fifths>0</fifths><mode>minor</mode>') + '<barline location="left"><repeat direction="forward"/></barline>'
      + '<direction><direction-type><dynamics><mf/></dynamics></direction-type></direction>'
      + N('A4', 1, { notations: '<technical><fingering>2</fingering></technical><articulations><staccato/></articulations><slur type="start"/>' })
      + N('B4', 1, { notations: '<articulations><accent/></articulations>' }) + N('C5', 1, { notations: '<slur type="stop"/>' }) + N('E5', 1, { notations: '<fermata/>' })
      + '<barline location="right"><repeat direction="backward"/></barline>';
    const n = parseMusicXml(score([{ name: 'P', measures: [m1] }]));
    const ns = n.staves[0].notes;
    expect(n.key).toBe('Am'); expect(ns[0].dyn).toBe('mf'); expect(ns[0].fing).toEqual([2]); expect(ns[0].art).toBe('stacc'); expect(ns[0].slur).toBe('start'); expect(ns[0].repStart).toBe(true);
    expect(ns[1].art).toBe('accent'); expect(ns[2].slur).toBe('end'); expect(ns[3].ferm).toBe(true); expect(ns[3].repEnd).toBe(true);
  });

  it('puts a dynamic written mid-bar on the next note, and reads chord symbols', () => {
    const m = attrs(1) + N('C5', 1) + '<harmony><root><root-step>F</root-step></root><kind>major</kind></harmony><direction><direction-type><dynamics><p/></dynamics></direction-type></direction>' + N('F5', 1) + '<harmony><root><root-step>B</root-step><root-alter>-1</root-alter></root><kind>minor-seventh</kind></harmony>' + N('D5', 2);
    const ns = parseMusicXml(score([{ name: 'P', measures: [m] }])).staves[0].notes;
    expect(ns[0].dyn).toBeUndefined(); expect(ns[1].dyn).toBe('p'); expect(ns[1].sym).toBe('F'); expect(ns[2].sym).toBe('Bbm7');
  });

  it('reads tempo from a metronome mark, counted in the beat of the metre', () => {
    const tempo = (head: string, t: [number, number]) => parseMusicXml(score([{ name: 'P', measures: [attrs(2, 0, t) + head + N('C5', t[1] === 8 ? 3 : 2) + N('D5', t[1] === 8 ? 3 : 6)] }])).tempo;
    expect(tempo('<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>120</per-minute></metronome></direction-type></direction>', [4, 4])).toBe(120);
    expect(tempo('<direction><direction-type><metronome><beat-unit>quarter</beat-unit><beat-unit-dot/><per-minute>60</per-minute></metronome></direction-type><sound tempo="90"/></direction>', [6, 8])).toBe(60);
    expect(tempo('<sound tempo="90"/>', [6, 8])).toBe(60);
  });

  it('skips grace notes and warns', () => {
    const r = readMusicXml(score([{ name: 'P', measures: [attrs(1) + '<note><grace/>' + pitch('D5') + '</note>' + N('C5', 4)] }]));
    expect(r.passage.staves[0].notes.length).toBe(1); expect(r.warnings.join(' ')).toMatch(/Grace/);
  });

  it('reads the title and composer', () => {
    const r = readMusicXml(score([{ name: 'P', measures: [attrs(1) + N('C5', 4)] }], '<work><work-title>Little Tune</work-title></work><identification><creator type="composer">Anon.</creator></identification>'));
    expect(r.title).toBe('Little Tune'); expect(r.composer).toBe('Anon.'); expect(r.passage.title).toBe('Little Tune');
  });

  it('unpacks a compressed .mxl through META-INF/container.xml', () => {
    const xml = score([{ name: 'Piano', measures: [attrs(1) + N('C5', 4)] }]);
    const zip = zipSync({
      mimetype: strToU8('application/vnd.recordare.musicxml'),
      'META-INF/container.xml': strToU8('<?xml version="1.0"?><container><rootfiles><rootfile full-path="score/song.musicxml" media-type="application/vnd.recordare.musicxml+xml"/></rootfiles></container>'),
      'score/song.musicxml': strToU8(xml), 'other.xml': strToU8('<nope/>'),
    });
    expect(unzipMxl(zip)).toBe(xml);
    expect(readScoreBytes(zip).passage.staves[0].notes.length).toBe(1);
    expect(readScoreBytes(strToU8(xml)).passage.staves[0].notes.length).toBe(1);
  });

  it('gives plain errors for files it cannot read', () => {
    expect(() => readMusicXml('<a><b></a')).toThrow(/not valid XML/);
    expect(() => readMusicXml('<html></html>')).toThrow(/not a MusicXML/);
    expect(() => readMusicXml('<score-timewise/>')).toThrow(/timewise/);
    expect(() => readMusicXml(score([{ name: 'P', measures: [attrs(1) + N('r', 4)] }]))).toThrow(/No notes/);
    expect(() => readScoreBytes(new Uint8Array([0x50, 0x4b, 1, 2, 3]))).toThrow(/could not be unpacked/);
  });
});
