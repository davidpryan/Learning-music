// The piece library: every piece the app ships, with where it came from, its licence, its level and its tags.
// Three sources, all public domain as compositions:
//  - the original pieces (pieces.ts), whose ids are kept so saved progress still matches;
//  - pieces converted by script from Mutopia Project editions their typesetters placed in the public domain;
//  - a few tunes encoded by hand.
// tests/library.test.ts checks every entry: it parses, its bars add up, its notes sit in a sensible range and
// mostly in its key, and it names a source and a licence.
import { mk, Passage } from '../passage';
import { PIECES, Piece } from './pieces';
import { PD_PIECES } from './library-pd';
import { MEMORY_PIECES } from './library-memory';

export type Style = 'nursery' | 'folk' | 'carol' | 'hymn' | 'spiritual' | 'song' | 'dance' | 'classical' | 'study' | 'lead';
export type Hands = 'rh' | 'lh' | 'both';
export const STYLE_NAME: Record<Style, string> = {
  nursery: 'Nursery', folk: 'Folk', carol: 'Carols', hymn: 'Hymns', spiritual: 'Spirituals', song: 'Songs', dance: 'Dances', classical: 'Classical', study: 'Studies', lead: 'Lead sheets',
};
export const HANDS_NAME: Record<Hands, string> = { rh: 'Right hand', lh: 'Left hand', both: 'Both hands' };

/** A piece as written in the source files. `rh` is the upper staff (or the only one), `lh` the lower. */
export interface PdEntry {
  id: string; title: string; composer: string; style: Style; level: number; key: string; time: [number, number]; tempo: number;
  source: string; notes: string; rh: string; lh?: string; clefs?: ('treble' | 'bass')[]; licence?: string;
}
export interface LibPiece extends Piece {
  composer: string; licence: string; notes: string;
  tags: { hands: Hands; style: Style; key: string; time: string };
  text: { rh: string; lh?: string };
}

const LIC_MEM = 'Composition in the public domain; this encoding MIT';
const LIC_PD = 'Public domain: the composition, and the Mutopia Project edition it was converted from';
const T = 'Traditional';

/** Style, and where needed a clearer title, for the original pieces. */
const ORIGINAL: Record<string, [Style, string?]> = {
  mary: ['nursery'], hotcross: ['nursery'], rhody: ['folk'], lightly: ['folk'], cuckoo: ['folk'], ode: ['classical'], twinkle: ['nursery'],
  frere: ['nursery'], london: ['nursery'], row: ['nursery'], oldmac: ['nursery'], yankee: ['folk'], jingle: ['song'], auclair: ['folk'],
  aura: ['song'], saints: ['spiritual'], wenceslas: ['carol'], skip: ['folk'], longago: ['song'], largo: ['classical'], surprise: ['classical'],
  camptown: ['song'], avignon: ['folk'], weasel: ['nursery'], mice: ['nursery'], mary2: ['nursery'], ode2: ['classical'], twinkle2: ['nursery'],
  jingle2: ['song'], largo2: ['classical'], canon: ['classical'], amazing: ['hymn'], susanna: ['song'], joy: ['carol'], silent: ['carol'],
  brahms: ['classical'], alouette: ['folk'], deck: ['carol'], auld: ['folk'], minuet: ['classical', 'Minuet in G (first eight bars)'], birthday: ['song'],
  wewish: ['carol'], nacht: ['classical'], frere2: ['nursery'], longago2: ['song'], twinkle3: ['lead'], ode3: ['lead'], aura3: ['lead'],
};

const handsOf = (p: Passage): Hands => (p.staves.length > 1 ? 'both' : p.staves[0].clef === 'bass' ? 'lh' : 'rh');
const timeStr = (t: [number, number]) => `${t[0]}/${t[1]}`;

function fromOriginal(p: Piece): LibPiece {
  const [style, title] = ORIGINAL[p.id] ?? ['folk'];
  const trad = !p.by || p.by === T;
  return {
    ...p, title: title ?? p.title, composer: p.by ?? T, licence: p.license, source: trad ? 'traditional' : 'Encoded from memory of the public-domain melody',
    notes: 'One of the first pieces in the app, encoded from memory; not checked against a printed source.',
    tags: { hands: handsOf(p.passage), style, key: p.passage.key, time: timeStr(p.passage.time) }, text: p.text ?? { rh: '' },
  };
}
function fromEntry(e: PdEntry, licence: string): LibPiece {
  const passage = mk(e.rh, { key: e.key, time: e.time, tempo: e.tempo, bass: e.lh, title: e.title, clef: e.clefs?.[0] });
  if (e.clefs?.[1] && passage.staves[1]) passage.staves[1].clef = e.clefs[1];
  return {
    id: e.id, title: e.title, by: e.composer, composer: e.composer, level: e.level, passage, source: e.source, license: e.licence ?? licence, licence: e.licence ?? licence,
    notes: e.notes, tags: { hands: handsOf(passage), style: e.style, key: e.key, time: timeStr(e.time) }, text: { rh: e.rh, lh: e.lh },
  };
}
/** Left-hand versions of a few first tunes: the same notes an octave or two lower, on the bass staff. */
const down = (text: string, n: number) => text.replace(/([A-G](?:##|#|bb|b)?)(-?\d)/g, (_, l: string, o: string) => l + (Number(o) - n));
const LH_ONLY: [string, string, number][] = [['mary', 'Mary Had a Little Lamb (left hand)', 1], ['hotcross', 'Hot Cross Buns (left hand)', 1], ['ode', 'Ode to Joy (left hand)', 1], ['entchen', 'Alle meine Entchen (left hand)', 1], ['westminster', 'Westminster Chimes (left hand)', 2]];

function build(): LibPiece[] {
  const out: LibPiece[] = PIECES.map(fromOriginal);
  for (const e of MEMORY_PIECES) out.push(fromEntry(e, e.licence ?? LIC_MEM));
  for (const e of PD_PIECES) out.push(fromEntry(e, LIC_PD));
  for (const [id, title, n] of LH_ONLY) {
    const src = out.find((x) => x.id === id); if (!src) continue;
    const e: PdEntry = { id: 'lh-' + id, title, composer: src.composer, style: src.tags.style, level: Math.max(2, Math.min(4, src.level)), key: src.passage.key, time: src.passage.time,
      tempo: src.passage.tempo, source: src.source, notes: `The ${src.title} melody, ${n === 1 ? 'an octave' : 'two octaves'} lower for the left hand. ${src.notes}`, rh: down(src.text.rh, n), clefs: ['bass'] };
    out.push(fromEntry(e, src.licence));
  }
  return out;
}
export const LIBRARY: LibPiece[] = build();
const BY_ID = new Map(LIBRARY.map((p) => [p.id, p]));
export const pieceById = (id: string): LibPiece | undefined => BY_ID.get(id);
