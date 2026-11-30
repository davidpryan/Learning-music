// Public-domain tunes encoded by hand for Learning Music. Each entry says how it was checked.
import type { PdEntry } from './library';

const MEM = 'Encoded from memory of the well-known tune; not checked against a printed source.';
export const MEMORY_PIECES: PdEntry[] = [
  // ---- level 2: one hand, one or two positions ----
  { id: 'entchen', title: 'Alle meine Entchen', composer: 'German folk song', style: 'nursery', level: 2, key: 'C', time: [4, 4], tempo: 96, source: 'traditional', notes: MEM,
    rh: 'C4 D4 E4 F4 | G4/2 G4/2 | A4 A4 A4 A4 | G4/4 | A4 A4 A4 A4 | G4/4 | F4 F4 F4 F4 | E4/2 E4/2 | D4 D4 D4 D4 | C4/4' },
  { id: 'westminster', title: 'Westminster Chimes', composer: 'Traditional (Cambridge Quarters, 1793)', style: 'folk', level: 2, key: 'C', time: [3, 4], tempo: 80, source: 'traditional',
    notes: 'The four changes of the hour chime, moved from E major to C. Encoded from memory; not checked against a printed source.',
    rh: 'C5 E5 D5 | G4/3 | C5 D5 E5 | C5/3 | E5 C5 D5 | G4/3 | G4 D5 E5 | C5/3' },
  // ---- level 5 and 6: minor keys, dotted rhythms, simple hands together ----
  { id: 'entchen2', title: 'Alle meine Entchen (two hands)', composer: 'German folk song', style: 'nursery', level: 5, key: 'C', time: [4, 4], tempo: 92, source: 'traditional', notes: MEM + ' The left hand is a simple accompaniment written for this app.',
    rh: 'C4 D4 E4 F4 | G4/2 G4/2 | A4 A4 A4 A4 | G4/4 | A4 A4 A4 A4 | G4/4 | F4 F4 F4 F4 | E4/2 E4/2 | D4 D4 D4 D4 | C4/4',
    lh: 'C3/4 | C3/4 | F3/4 | C3/4 | F3/4 | C3/4 | G2/4 | C3/4 | G2/4 | C3/4' },
  { id: 'sakura', title: 'Sakura, Sakura', composer: 'Japanese folk song', style: 'folk', level: 5, key: 'Am', time: [4, 4], tempo: 66, source: 'traditional', notes: MEM,
    rh: 'A4 A4 B4/2 | A4 A4 B4/2 | A4 B4 C5 B4 | A4 B4/0.5 A4/0.5 F4/2 | E4 C4 E4 F4 | E4 E4/0.5 C4/0.5 B3/2 | A4 B4 C5 B4 | A4 B4/0.5 A4/0.5 F4/2 | E4 C4 E4 F4 | E4 E4/0.5 C4/0.5 B3/2 | A4 A4 B4/2 | A4 A4 B4/2 | E4 F4 B4/0.5 A4/0.5 F4 | E4/4' },
  { id: 'sailor', title: 'What Shall We Do with the Drunken Sailor', composer: 'Traditional sea shanty', style: 'folk', level: 5, key: 'Dm', time: [4, 4], tempo: 100, source: 'traditional', notes: MEM,
    rh: 'A4 A4/0.5 A4/0.5 A4 A4/0.5 A4/0.5 | A4 D4 F4 A4 | G4 G4/0.5 G4/0.5 G4 G4/0.5 G4/0.5 | G4 C4 E4 G4 | A4 A4/0.5 A4/0.5 A4 A4/0.5 A4/0.5 | A4 B4 C5 D5 | C5 A4 G4 E4 | D4/2 D4/2 | A4/2 A4/2 | A4 D4 F4 A4 | G4/2 G4/2 | G4 C4 E4 G4 | A4/2 A4/2 | A4 B4 C5 D5 | C5 A4 G4 E4 | D4/2 D4/2' },
  { id: 'sailor2', title: 'Drunken Sailor (two hands)', composer: 'Traditional sea shanty', style: 'folk', level: 6, key: 'Dm', time: [4, 4], tempo: 92, source: 'traditional', notes: MEM + ' The left hand is a simple accompaniment written for this app.',
    rh: 'A4 A4/0.5 A4/0.5 A4 A4/0.5 A4/0.5 | A4 D4 F4 A4 | G4 G4/0.5 G4/0.5 G4 G4/0.5 G4/0.5 | G4 C4 E4 G4 | A4 A4/0.5 A4/0.5 A4 A4/0.5 A4/0.5 | A4 B4 C5 D5 | C5 A4 G4 E4 | D4/2 D4/2',
    lh: '[D3 A3]/4 | [D3 A3]/4 | [C3 G3]/4 | [C3 G3]/4 | [D3 A3]/4 | [D3 A3]/4 | [C3 G3]/2 [A2 E3]/2 | [D3 A3]/4' },
  { id: 'korobeiniki', title: 'Korobeiniki', composer: 'Russian folk song', style: 'folk', level: 6, key: 'Am', time: [4, 4], tempo: 112, source: 'traditional', notes: MEM,
    rh: '|: E5 B4/0.5 C5/0.5 D5 C5/0.5 B4/0.5 | A4 A4/0.5 C5/0.5 E5 D5/0.5 C5/0.5 | B4/1.5 C5/0.5 D5 E5 | C5 A4 A4/2 | r/0.5 D5 F5/0.5 A5 G5/0.5 F5/0.5 | E5/1.5 C5/0.5 E5 D5/0.5 C5/0.5 | B4 B4/0.5 C5/0.5 D5 E5 | C5 A4 A4/2 :|' },
  { id: 'korobeiniki2', title: 'Korobeiniki (two hands)', composer: 'Russian folk song', style: 'folk', level: 6, key: 'Am', time: [4, 4], tempo: 100, source: 'traditional', notes: MEM + ' The left hand is a simple accompaniment written for this app.',
    rh: 'E5 B4/0.5 C5/0.5 D5 C5/0.5 B4/0.5 | A4 A4/0.5 C5/0.5 E5 D5/0.5 C5/0.5 | B4/1.5 C5/0.5 D5 E5 | C5 A4 A4/2 | r/0.5 D5 F5/0.5 A5 G5/0.5 F5/0.5 | E5/1.5 C5/0.5 E5 D5/0.5 C5/0.5 | B4 B4/0.5 C5/0.5 D5 E5 | C5 A4 A4/2',
    lh: '[A2 E3]/4 | [A2 E3]/4 | [E2 B2]/4 | [A2 E3]/4 | [D3 A3]/4 | [C3 G3]/4 | [E2 B2]/4 | [A2 E3]/4' },
  { id: 'mountain-king', title: 'In the Hall of the Mountain King (theme)', composer: 'Edvard Grieg', style: 'classical', level: 6, key: 'Bm', time: [4, 4], tempo: 96, source: 'Encoded from memory of the public-domain melody', notes: 'The opening theme, twice. ' + MEM,
    rh: 'B3/0.5 C#4/0.5 D4/0.5 E4/0.5 F#4/0.5 D4/0.5 F#4 | E#4/0.5 C#4/0.5 E#4 E4/0.5 C4/0.5 E4 | B3/0.5 C#4/0.5 D4/0.5 E4/0.5 F#4/0.5 D4/0.5 F#4/0.5 B4/0.5 | A4/0.5 F#4/0.5 D4/0.5 F#4/0.5 A4/2 | B3/0.5 C#4/0.5 D4/0.5 E4/0.5 F#4/0.5 D4/0.5 F#4 | E#4/0.5 C#4/0.5 E#4 E4/0.5 C4/0.5 E4 | B3/0.5 C#4/0.5 D4/0.5 E4/0.5 F#4/0.5 D4/0.5 F#4/0.5 B4/0.5 | A4/0.5 F#4/0.5 D4/0.5 F#4/0.5 A4/2' },
  // ---- carols and hymns ----
  { id: 'adeste', title: 'O Come, All Ye Faithful (opening)', composer: 'John Francis Wade', style: 'carol', level: 5, key: 'G', time: [4, 4], tempo: 88, source: 'Encoded from memory of the public-domain melody', notes: 'The first two lines. ' + MEM,
    rh: 'x/3 G4 | G4/2 D4 G4 | A4/2 D4/2 | B4 A4 B4 C5 | B4/2 A4 G4 | G4/2 F#4 E4 | F#4 G4 A4 B4 | F#4/2 E4/1.5 D4/0.5 | D4/3' },
  { id: 'godrest', title: 'God Rest You Merry, Gentlemen (verse)', composer: 'Traditional English carol', style: 'carol', level: 5, key: 'Em', time: [4, 4], tempo: 100, source: 'traditional', notes: 'The verse, without the refrain. ' + MEM,
    rh: 'x/3 E4 | E4 B4 B4 A4 | G4 F#4 E4 D4 | E4 F#4 G4 A4 | B4/3 E4 | E4 B4 B4 A4 | G4 F#4 E4 D4 | E4 F#4 G4 A4 | B4/3' },
  { id: 'hark', title: 'Hark! The Herald Angels Sing', composer: 'Felix Mendelssohn', style: 'carol', level: 6, key: 'G', time: [4, 4], tempo: 96, source: 'Encoded from memory of the public-domain melody', notes: MEM,
    rh: 'D4 G4 G4/1.5 F#4/0.5 | G4 B4 B4 A4 | D5 D5 D5/1.5 C5/0.5 | B4 A4 B4/2 | D4 G4 G4/1.5 F#4/0.5 | G4 B4 B4 A4 | D5 A4 A4/1.5 F#4/0.5 | F#4 E4 D4/2 | D5 D5 D5 G4 | C5 B4 B4 A4 | D5 D5 D5 G4 | C5 B4 B4 A4 | E5 E5 E5 D5 | C5 B4 C5/2 | A4 B4/0.5 C5/0.5 D5/1.5 G4/0.5 | G4 A4 B4/2 | E5/1.5 E5/0.5 E5 D5 | C5 B4 C5/2 | A4 B4/0.5 C5/0.5 D5/1.5 G4/0.5 | G4 A4 G4/2' },
  { id: 'angels', title: 'Angels We Have Heard on High', composer: 'Traditional French carol', style: 'carol', level: 6, key: 'F', time: [4, 4], tempo: 96, source: 'traditional', notes: MEM,
    rh: 'A4 A4 A4 C5 | C5/1.5 Bb4/0.5 A4/2 | A4 G4 A4 C5 | A4/1.5 G4/0.5 F4/2 | A4 A4 A4 C5 | C5/1.5 Bb4/0.5 A4/2 | A4 G4 A4 C5 | A4/1.5 G4/0.5 F4/2 | C5/2 D5/0.5 C5/0.5 Bb4/0.5 A4/0.5 | Bb4/2 C5/0.5 Bb4/0.5 A4/0.5 G4/0.5 | A4/2 Bb4/0.5 A4/0.5 G4/0.5 F4/0.5 | G4/1.5 C4/0.5 C4/2 | F4 G4 A4 Bb4 | A4/2 G4/2 | C5/2 D5/0.5 C5/0.5 Bb4/0.5 A4/0.5 | Bb4/2 C5/0.5 Bb4/0.5 A4/0.5 G4/0.5 | A4/2 Bb4/0.5 A4/0.5 G4/0.5 F4/0.5 | G4/1.5 C4/0.5 C4/2 | F4 G4 A4 Bb4 | A4/2 G4/2 | F4/4' },
  { id: 'old100', title: 'Old Hundredth (Doxology)', composer: 'Louis Bourgeois, Genevan Psalter (1551)', style: 'hymn', level: 4, key: 'G', time: [4, 4], tempo: 88, source: 'Encoded from memory of the public-domain melody', notes: 'In even half notes, as many hymnals print it. ' + MEM,
    rh: 'G4/2 G4/2 | F#4/2 E4/2 | D4/2 G4/2 | A4/2 B4/2^ | B4/2 B4/2 | B4/2 A4/2 | G4/2 C5/2 | B4/2 A4/2^ | G4/2 A4/2 | B4/2 A4/2 | G4/2 E4/2 | F#4/2 G4/2^ | D5/2 B4/2 | G4/2 A4/2 | C5/2 B4/2 | A4/2 G4/2^' },
  // ---- classical ----
  { id: 'fur-elise', title: 'Für Elise (opening)', composer: 'Ludwig van Beethoven', style: 'classical', level: 7, key: 'Am', time: [3, 8], tempo: 44, source: 'https://github.com/MutopiaProject/MutopiaProject/tree/master/ftp/BeethovenLv/WoO59/fur_Elise_WoO59',
    notes: 'The first eight bars and the first ending. Written by hand and checked note by note against the public-domain Mutopia edition (Breitkopf & Härtel, 1888).',
    rh: 'x/1 {pp} E5/0.25 D#5/0.25 | E5/0.25 D#5/0.25 E5/0.25 B4/0.25 D5/0.25 C5/0.25 | A4/0.5 r/0.25 C4/0.25 E4/0.25 A4/0.25 | B4/0.5 r/0.25 E4/0.25 G#4/0.25 B4/0.25 | C5/0.5 r/0.25 E4/0.25 E5/0.25 D#5/0.25 | E5/0.25 D#5/0.25 E5/0.25 B4/0.25 D5/0.25 C5/0.25 | A4/0.5 r/0.25 C4/0.25 E4/0.25 A4/0.25 | B4/0.5 r/0.25 E4/0.25 C5/0.25 B4/0.25 | A4',
    lh: 'x/1 r/0.5 | r/1.5 | A2/0.25 E3/0.25 A3/0.25 r/0.25 r/0.5 | E2/0.25 E3/0.25 G#3/0.25 r/0.25 r/0.5 | A2/0.25 E3/0.25 A3/0.25 r/0.25 r/0.5 | r/1.5 | A2/0.25 E3/0.25 A3/0.25 r/0.25 r/0.5 | E2/0.25 E3/0.25 G#3/0.25 r/0.25 r/0.5 | A2/0.25 E3/0.25 A3/0.25 r/0.25' },
];
