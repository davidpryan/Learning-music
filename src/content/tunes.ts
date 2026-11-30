// Well-known public-domain tunes, split into phrases, for playing by ear and for accompanying from chord symbols.
// Encoded for this project in its own text notation (see passage.ts). `lead`: the tune is whole bars and carries chord
// symbols, so it can be played with a left-hand pattern. Major keys use I, ii, IV, V and vi; minor keys use i, iv, V (with
// the raised leading tone), III, VI and VII. A tune with a pickup starts with a hidden rest (`x/2`) that fills the first
// bar, and its phrases are cut where the music breathes, so a phrase may start part way through a bar.
export interface Tune { id: string; title: string; by?: string; key: string; time: [number, number]; tempo: number; phrases: string[]; lead?: boolean }
const T = 'Traditional';
const t = (id: string, title: string, by: string, key: string, time: [number, number], tempo: number, phrases: string[], lead = false): Tune => ({ id, title, by, key, time, tempo, phrases, lead });

export const TUNES: Tune[] = [
  // ---- with chord symbols ----
  t('mary', 'Mary Had a Little Lamb', T, 'C', [4, 4], 84, ['E4:C D4 C4 D4 E4 E4 E4/2', 'D4:G D4 D4/2 E4:C G4 G4/2', 'E4:C D4 C4 D4 E4 E4 E4 E4', 'D4:G D4 E4 D4 C4/4:C'], true),
  t('hotcross', 'Hot Cross Buns', T, 'C', [4, 4], 84, ['E4:C D4 C4/2 E4 D4 C4/2', 'C4/0.5:C C4/0.5 C4/0.5 C4/0.5 D4/0.5:G D4/0.5 D4/0.5 D4/0.5 E4:C D4 C4/2'], true),
  t('lightly', 'Lightly Row', T, 'C', [4, 4], 92, ['G4:C E4 E4/2 F4:G D4 D4/2', 'C4:C D4 E4 F4 G4 G4 G4/2', 'G4:C E4 E4/2 F4:G D4 D4/2', 'C4:C E4 G4 G4 C4/4'], true),
  t('twinkle', 'Twinkle, Twinkle, Little Star', T, 'C', [4, 4], 88, ['C4:C C4 G4 G4 A4:F A4 G4/2:C', 'F4:F F4 E4:C E4 D4:G D4 C4/2:C', 'G4:C G4 F4:F F4 E4:C E4 D4/2:G', 'G4:C G4 F4:F F4 E4:C E4 D4/2:G', 'C4:C C4 G4 G4 A4:F A4 G4/2:C', 'F4:F F4 E4:C E4 D4:G D4 C4/2:C'], true),
  t('ode', 'Ode to Joy', 'Ludwig van Beethoven', 'C', [4, 4], 92, ['E4:C E4 F4 G4 G4:G F4 E4 D4', 'C4:C C4 D4 E4 E4/1.5:C D4/0.5 D4/2:G', 'E4:C E4 F4 G4 G4:G F4 E4 D4', 'C4:C C4 D4 E4 D4/1.5:G C4/0.5 C4/2:C'], true),
  t('london', 'London Bridge', T, 'C', [4, 4], 100, ['G4/1.5:C A4/0.5 G4 F4 E4 F4 G4/2', 'D4:G E4 F4/2 E4:C F4 G4/2', 'G4/1.5:C A4/0.5 G4 F4 E4 F4 G4/2', 'D4/2:G G4/2 E4:C C4/3'], true),
  t('skip', 'Skip to My Lou', T, 'C', [4, 4], 104, ['E4:C E4 C4 C4 E4 E4 G4/2', 'D4:G D4 B3 B3 D4 D4 F4/2', 'E4:C E4 C4 C4 E4 E4 G4/2', 'D4:G E4/0.5 F4/0.5 E4 D4 C4/2:C C4/2'], true),
  t('auclair', 'Au Clair de la Lune', T, 'C', [4, 4], 92, ['C5:C C5 C5 D5 E5/2 D5/2:G', 'C5:C E5 D5:G D5 C5/4:C', 'C5:C C5 C5 D5 E5/2 D5/2:G', 'C5:C E5 D5:G D5 C5/4:C', 'D5:G D5 D5 D5 A4/2:Dm A4/2', 'D5:G C5 B4 A4 G4/4', 'C5:C C5 C5 D5 E5/2 D5/2:G', 'C5:C E5 D5:G D5 C5/4:C'], true),
  t('jingle', 'Jingle Bells', 'James Pierpont', 'C', [4, 4], 104, ['E4:C E4 E4/2 E4 E4 E4/2', 'E4 G4 C4/1.5 D4/0.5 E4/4', 'F4:F F4 F4/1.5 F4/0.5 F4:C E4 E4 E4/0.5 E4/0.5', 'E4:G D4 D4 E4 D4/2 G4/2'], true),
  t('cuckoo', 'Cuckoo', T, 'C', [3, 4], 96, ['G4:C E4 r/1 G4 E4 r/1', 'D4:G C4 D4 C4/3:C', 'D4:G D4 E4 F4/2 D4', 'E4:C E4 F4 G4/2 E4', 'G4:C E4 r/1 G4 E4 r/1', 'F4:G E4 D4 C4/3:C'], true),
  t('silent', 'Silent Night', 'Franz Xaver Gruber', 'C', [3, 4], 76, ['G4/1.5:C A4/0.5 G4 E4/3', 'G4/1.5 A4/0.5 G4 E4/3', 'D5/2:G D5 B4/3', 'C5/2:C C5 G4/3'], true),
  // ---- minor keys, with chord symbols ----
  t('greensleeves', 'Greensleeves', T, 'Am', [3, 4], 100, ['x/2 A4:Am C5/2 D5 E5/1.5:C F5/0.5 E5 D5/2:G B4', 'G4/1.5:G A4/0.5 B4 C5/2:Am A4 A4/1.5:E G#4/0.5 A4 B4/2 G#4 E4/2:Am', 'A4 C5/2 D5 E5/1.5:C F5/0.5 E5 D5/2:G B4', 'G4/1.5:G A4/0.5 B4 C5/1.5:Am B4/0.5 A4 G#4/1.5:E F#4/0.5 G#4 A4/3:Am'], true),
  t('godrest', 'God Rest Ye Merry, Gentlemen', T, 'Em', [4, 4], 108, ['x/3 E4:Em E4 B4 B4 A4 G4 F#4 E4 D4 E4 F#4 G4 A4 B4/3:B', 'E4 E4:Em B4 B4 A4 G4 F#4 E4 D4 E4 F#4 G4 A4 B4/3:B', 'B4 C5:Am A4 B4 C5 D5:D E5 B4:B7 A4 G4:Em E4 F#4 G4 A4/2:D', 'G4 A4 B4/2:G C5:C B4 B4:B7 A4 G4 F#4 E4/2:Em G4/0.5 F#4/0.5 E4 A4/2:D', 'G4 A4 B4:G C5 D5 E5 B4:B7 A4 G4 F#4 E4/3:Em r/1'], true),
  t('sailor', 'Drunken Sailor', T, 'Em', [4, 4], 112, ['B4:Em B4/0.5 B4/0.5 B4 B4/0.5 B4/0.5 B4 E4 G4 B4', 'A4:D A4/0.5 A4/0.5 A4 A4/0.5 A4/0.5 A4 D4 F#4 A4', 'B4:Em B4/0.5 B4/0.5 B4 B4/0.5 B4/0.5 B4 C#5 D5 E5', 'D5:D B4 A4 F#4 E4/2:Em E4 r/1', 'B4/2:Em B4/1.5 B4/0.5 B4 E4 G4 B4', 'A4/2:D A4/1.5 A4/0.5 A4 D4 F#4 A4', 'B4/2:Em B4/1.5 B4/0.5 B4 C#5 D5 E5', 'D5:D B4 A4 F#4 E4/2:Em E4 r/1'], true),
  t('wayfaring', 'Wayfaring Stranger', T, 'Dm', [3, 4], 84, ['x/1.5 D4/0.5:Dm D4/0.5 A4/0.5 A4/1.5 G4/0.5 A4/0.5 G4/0.5 F4/0.5 D4 D4/0.5 D4/0.5 A4/0.5 G4/1.5:Gm F4/0.5 D4/0.5 C4/0.5 D4/1.5:Dm', 'A4/0.5 A4/0.5 C5/0.5 D5/1.5 A4/0.5 C5/0.5 D5/0.5 A4/0.5:C G4 A4/0.5 A4/0.5 C5/0.5 D5/1.5:Dm A4/0.5 C5/0.5 C5/0.5 A4/1.5:A', 'D4/0.5 D4/0.5 A4/0.5 A4/1.5:Dm G4/0.5 A4/0.5 G4/0.5 F4/0.5 D4 D4/0.5 D4/0.5 A4/0.5 G4/1.5:C F4/0.5 D4/0.5 C4/0.5 D4/1.5:Dm r/1.5'], true),
  // ---- melody only, for playing by ear ----
  t('frere', 'Frère Jacques', T, 'C', [4, 4], 96, ['C4 D4 E4 C4 C4 D4 E4 C4', 'E4 F4 G4/2 E4 F4 G4/2', 'G4/0.5 A4/0.5 G4/0.5 F4/0.5 E4 C4 G4/0.5 A4/0.5 G4/0.5 F4/0.5 E4 C4', 'C4 G3 C4/2 C4 G3 C4/2']),
  t('saints', 'When the Saints Go Marching In', T, 'C', [4, 4], 108, ['C4 E4 F4 G4/4', 'C4 E4 F4 G4/2 E4/2 C4/2 E4/2 D4/4']),
  t('mice', 'Three Blind Mice', T, 'C', [6, 8], 72, ['E4/1.5 D4/1.5 C4/3', 'G4/1.5 F4/1 F4/0.5 E4/3']),
  t('largo', 'Largo (New World Symphony)', 'Antonín Dvořák', 'C', [4, 4], 66, ['E4/1.5 G4/0.5 G4/2 E4/1.5 D4/0.5 C4/2', 'D4/1.5 E4/0.5 G4/1.5 E4/0.5 D4/4']),
  t('surprise', 'Surprise Symphony', 'Joseph Haydn', 'C', [4, 4], 100, ['C4 C4 E4 E4 G4 G4 E4/2', 'F4 F4 D4 D4 B3 B3 G3/2']),
  t('oldmac', 'Old MacDonald', T, 'G', [4, 4], 100, ['G4 G4 G4 D4 E4 E4 D4/2', 'B4 B4 A4 A4 G4/3']),
  t('yankee', 'Yankee Doodle', T, 'C', [4, 4], 108, ['C4 C4 D4 E4 C4 E4 D4 G3', 'C4 C4 D4 E4 C4/2 B3/2', 'C4 C4 D4 E4 F4 E4 D4 C4', 'B3 G3 A3 B3 C4/2 C4/2']),
  t('row', 'Row, Row, Row Your Boat', T, 'C', [6, 8], 72, ['C4/1.5 C4/1.5 C4/1 D4/0.5 E4/1.5', 'E4/1 D4/0.5 E4/1 F4/0.5 G4/3', 'C5/0.5 C5/0.5 C5/0.5 G4/0.5 G4/0.5 G4/0.5 E4/0.5 E4/0.5 E4/0.5 C4/0.5 C4/0.5 C4/0.5', 'G4/1 F4/0.5 E4/1 D4/0.5 C4/3']),
  t('deck', 'Deck the Halls', T, 'C', [4, 4], 112, ['G4/1.5 F4/0.5 E4 D4 C4 D4 E4 C4', 'D4/0.5 E4/0.5 F4/0.5 D4/0.5 E4/1.5 D4/0.5 C4 B3 C4/2']),
  t('birthday', 'Happy Birthday to You', 'Patty and Mildred Hill', 'C', [3, 4], 96, ['x/2 G3/0.75 G3/0.25 A3 G3 C4 B3/2', 'G3/0.75 G3/0.25 A3 G3 D4 C4/2', 'G3/0.75 G3/0.25 G4 E4 C4 B3 A3', 'F4/0.75 F4/0.25 E4 C4 D4 C4/3']),
  t('amazing', 'Amazing Grace', T, 'G', [3, 4], 84, ['x/2 D4 G4/2 B4/0.5 G4/0.5 B4/2 A4 G4/2 E4 D4/2', 'D4 G4/2 B4/0.5 G4/0.5 B4/2 A4 D5/3']),
  t('joy', 'Joy to the World', 'Lowell Mason', 'C', [4, 4], 92, ['C5/2 B4/1.5 A4/0.5 G4/3 F4 E4/2 D4/2 C4/3']),
  t('brahms', 'Lullaby', 'Johannes Brahms', 'C', [3, 4], 76, ['E4/0.5 E4/0.5 G4/2 E4/0.5 E4/0.5 G4/2', 'E4/0.5 G4/0.5 C5 B4/1.5 A4/0.5 A4 G4', 'D4/0.5 E4/0.5 F4/2 D4/0.5 E4/0.5 F4/2', 'D4/0.5 F4/0.5 B4/0.5 A4/0.5 G4 B4 C5/3']),
  t('auld', 'Auld Lang Syne', T, 'C', [4, 4], 88, ['x/3 G3 C4/1.5 C4/0.5 C4 E4 D4/1.5 C4/0.5 D4 E4', 'C4/1.5 C4/0.5 E4 G4 A4/3', 'A4 G4/1.5 E4/0.5 E4 C4 D4/1.5 C4/0.5 D4 E4', 'C4/1.5 A3/0.5 A3 G3 C4/3']),
];
export const LEAD_TUNES = TUNES.filter((x) => x.lead);
export const isMinor = (tn: Tune) => /m$/.test(tn.key);
