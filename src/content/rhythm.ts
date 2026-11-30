// The Rhythm track and the score-markings lessons.
//
// Rhythm is felt before it is read (Dalcroze, Kodaly, Gordon: "sound before symbol"), so the track starts with the
// pulse in real music, then counting, then one-beat cells read as whole words, then an inner pulse with the click
// fading away, then triplets and swing, compound and cut time, and finally two hands at once.
import { L, s, tr, u, Lesson } from './types';

const CELLS_BASIC = ['q', 'ee', 'ssss', 'ess', 'sse'], CELLS_SYNC = ['re', 'ses', 'des', 'qr'];

export const RHYTHM: Lesson[] = [
  // ---------------- Level 1: Feel the pulse ----------------
  L('RH.1', 'rhythm', 1, 'Find the beat', [
    s('Almost all music has a beat: the steady pulse you would tap your foot to. It does not change when the notes get faster or slower; the notes are laid over it.', { click: 80, label: 'A steady beat' }),
    s('Feel it before you read it. Listen to the music, find the pulse, and tap with it. Do not try to tap the melody; tap the beat underneath.', undefined, tr('R7', { feel: 'chords', bars: 4 })),
    s('Now harder: a melody with no click after the count-in. The beat is still there, inside the music. Keep tapping evenly even when the tune holds a long note.', undefined, tr('R7', { feel: 'melody', bars: 4 })),
  ], [u('R7', 'Tap the beat with chords', { feel: 'chords', bars: 4 }), u('R7', 'Tap the beat in a melody', { feel: 'melody', bars: 4 }), u('R7', 'The beat in 3/4', { feel: 'chords', bars: 4, time: '3/4' })]),
  L('RH.2', 'rhythm', 1, 'Count out loud', [
    s('Counting out loud ties the notes to the beat. Say the beat numbers, 1 2 3 4, and say "and" for the halfway point of a beat: 1 & 2 & 3 & 4 &.', { staff: 'B4/0.5 B4/0.5 B4/0.5 B4/0.5 B4/0.5 B4/0.5 B4/0.5 B4/0.5', perc: true, play: true }),
    s('Keep counting through long notes and rests. A half note on beat 1 is "1 2", and the 2 is said even though nothing new sounds.', { staff: 'B4/2 B4 B4 r/1 B4 B4/2', perc: true, play: true }),
    s('Tap this rhythm while counting out loud. With the microphone on, your counting itself is heard as the taps, so say only the numbers that have a note.', undefined, tr('R1', { level: 1, bars: 2 })),
  ], [u('R1', 'Quarters and halves, counted', { level: 1, bars: 4 }), u('R1', 'Counted in 3/4', { level: 2, bars: 4, time: '3/4' })]),

  // ---------------- Level 2: Beat cells ----------------
  L('RH.3', 'rhythm', 2, 'Rhythms as words', [
    s('There are only a few ways to fill one beat. Learn each as a whole word, the way you read "the" without spelling it: one quarter, two eighths, four sixteenths, and the two mixes.', { staff: 'B4 B4/0.5 B4/0.5 B4/0.25 B4/0.25 B4/0.25 B4/0.25 B4/0.5 B4/0.25 B4/0.25', perc: true, play: true }),
    s('Say them as you see them: "1", "1 &", "1 e & a", "1 & a", "1 e &". Once a cell is a word, a bar is four words, not twelve notes.', { staff: 'B4/0.25 B4/0.25 B4/0.5 B4/0.5 B4/0.25 B4/0.25 B4 B4/0.5 B4/0.5', perc: true, play: true }, tr('R8', { cells: CELLS_BASIC, way: 'see' })),
    s('Now by ear: hear one beat of rhythm and pick how it looks.', undefined, tr('R8', { cells: CELLS_BASIC, way: 'hear' })),
  ], [u('R8', 'Name the cell', { cells: CELLS_BASIC, way: 'see' }), u('R8', 'Hear the cell', { cells: CELLS_BASIC, way: 'hear' })]),
  L('RH.4', 'rhythm', 2, 'Switching between cells', [
    s('Most rhythm mistakes happen where one cell changes to another, not inside a hard cell. Practise the joins: look at the next beat while you play this one.', { staff: 'B4/0.5 B4/0.5 B4/0.25 B4/0.25 B4/0.25 B4/0.25 B4 B4/0.5 B4/0.25 B4/0.25', perc: true, play: true }),
    s('Tap it, counting the cells as words.', undefined, tr('R1', { level: 3, bars: 2 })),
  ], [u('R1', 'Eighths in changing cells', { level: 3, bars: 4 }), u('R1', 'Sixteenths in changing cells', { level: 6, bars: 4 })]),
  L('RH.5', 'rhythm', 2, 'Rests and off-beats', [
    s('A rest is a silent beat, counted all the same. "(1) &" starts with an eighth rest, so the note lands on the "and": an off-beat.', { staff: 'r/0.5 B4/0.5 r/0.5 B4/0.5 B4/2', perc: true, play: true }),
    s('Syncopation puts weight between the beats. In "1 e (&) a" the middle note is long and the last one leans into the next beat.', { staff: 'B4/0.25 B4/0.5 B4/0.25 B4 B4/0.75 B4/0.25 B4', perc: true, play: true }, tr('R8', { cells: [...CELLS_BASIC, ...CELLS_SYNC], way: 'see' })),
  ], [u('R8', 'Cells with rests and syncopation', { cells: [...CELLS_BASIC, ...CELLS_SYNC], way: 'see' }), u('R8', 'Hear syncopated cells', { cells: ['q', 'ee', ...CELLS_SYNC], way: 'hear' })]),

  // ---------------- Level 3: Inner pulse ----------------
  L('RH.6', 'rhythm', 3, 'Keep the beat yourself', [
    s('A metronome on every beat can do the counting for you. Musicians build an inner pulse by thinning the click out: first on beats 2 and 4 only, then on beat 1, then a bar on and a bar off.', { click: 80, label: 'Clicks on 2 and 4', beats: [2, 4] }),
    s('Tap this with the click on beats 2 and 4 only after the count-in.', undefined, tr('R1', { level: 3, bars: 4, clicks: '24' })),
    s('Now every other bar is silent. Keep the beat going through the gaps; the silent bars are graded too.', undefined, tr('R1', { level: 3, bars: 4, clicks: 'gaps' })),
  ], [u('R1', 'Click on 2 and 4', { level: 3, bars: 4, clicks: '24' }), u('R1', 'Click on beat 1 only', { level: 3, bars: 4, clicks: '1' }), u('R1', 'Bars without a click', { level: 3, bars: 8, clicks: 'gaps' }), u('R7', 'The beat under off-beat chords', { feel: 'offbeat', bars: 8 })]),
  L('RH.7', 'rhythm', 3, 'Rushing and dragging', [
    s('Most players speed up when the music gets exciting or hard (rushing) and slow down when it gets quiet or unsure (dragging). The first step to steady time is hearing it.'),
    s('Listen: does this hold its tempo, speed up or slow down? The first bar is always on tempo, as a reference.', undefined, tr('E10', { amount: 0.16 })),
  ], [u('E10', 'Hear an obvious drift', { amount: 0.16 }), u('E10', 'Hear a clear drift', { amount: 0.09 }), u('E10', 'Hear a subtle drift', { amount: 0.05 })]),

  // ---------------- Level 4: Triplets and swing ----------------
  L('RH.8', 'rhythm', 4, 'Triplets', [
    s('A triplet fits three notes into the time of two. Eighth-note triplets put three even notes in one beat, marked with a 3. Say "1-trip-let, 2-trip-let".', { staff: 'B4/t B4/t B4/t B4/0.5 B4/0.5 B4/t B4/t B4/t B4', perc: true, play: true }),
    s('The hard part is switching between two and three per beat. Keep the beat even; only the notes inside it change.', undefined, tr('R1', { level: 8, bars: 2 })),
  ], [u('R8', 'Triplet cells', { cells: ['q', 'ee', 'trip', 'ssss'], way: 'see' }), u('R1', 'Triplets and eighths', { level: 8, bars: 4 }), u('R8', 'Hear triplets', { cells: ['ee', 'trip', 'ssss'], way: 'hear' })]),
  L('RH.9', 'rhythm', 4, 'Swing', [
    s('In jazz, blues and much pop, eighth notes are written evenly but played long-short: "swing". The second eighth of each beat comes late, about two thirds of the way through.', { staff: 'B4/0.5 B4/0.5 B4/0.5 B4/0.5 B4 B4', perc: true, play: true }),
    s('There is no fixed swing ratio: it is nearly even when fast and very uneven when slow. Here the app swings at the triplet feel. Tap this, swung.', undefined, tr('R1', { level: 3, bars: 2, swing: true })),
  ], [u('R1', 'Swung eighths', { level: 3, bars: 4, swing: true })]),
  L('RH.10', 'rhythm', 4, 'Dotted eighth and sixteenth', [
    s('A dotted eighth and a sixteenth fill one beat as "1 (e &) a": long, then a quick note leaning into the next beat. It is the bounce in marches and many folk tunes.', { staff: 'B4/0.75 B4/0.25 B4/0.75 B4/0.25 B4/2', perc: true, play: true }),
    s('Do not let it slide into a triplet: the short note is a quarter of the beat, shorter than a triplet note.', undefined, tr('R8', { cells: ['ee', 'des', 'trip', 'ess'], way: 'hear' })),
  ], [u('R8', 'Dotted cells by ear', { cells: ['ee', 'des', 'trip', 'ess'], way: 'hear' }), u('R1', 'Dotted rhythms at tempo', { level: 6, bars: 4 })]),

  // ---------------- Level 5: Compound and cut time ----------------
  L('RH.11', 'rhythm', 5, 'Compound time: 6/8 and 12/8', [
    s('In 6/8 the beat is a dotted quarter, split in three, not two. Count "1 2 3 4 5 6" slowly, or feel two beats: "1-la-li 2-la-li". 12/8 is four of those beats in a bar.', { staff: 'B4/0.5 B4/0.5 B4/0.5 B4/1.5 B4 B4/0.5 B4/1.5', perc: true, time: [6, 8], play: true }),
    s('Tap a 6/8 rhythm, feeling two beats per bar.', undefined, tr('R1', { time: '6/8', bars: 2 })),
  ], [u('R1', '6/8 rhythms', { time: '6/8', bars: 4 }), u('R1', '12/8 rhythms', { time: '12/8', bars: 2 })]),
  L('RH.12', 'rhythm', 5, 'Cut time', [
    s('Cut time, written 2/2 or as a C with a line through it, is the same rhythm as 4/4 with a different beat: two half-note beats per bar. The notes look the same but the music moves in twos.', { staff: 'B4 B4 B4/2 B4/0.5 B4/0.5 B4 B4/2', perc: true, play: true }),
    s('The click now sounds twice a bar. Tap the rhythm.', undefined, tr('R1', { time: '2/2', level: 3, bars: 2 })),
  ], [u('R1', 'Cut-time rhythms', { time: '2/2', level: 3, bars: 4 })]),

  // ---------------- Level 6: Two hands ----------------
  L('RH.13', 'rhythm', 6, 'Two hands, two rhythms', [
    s('Piano music asks each hand for its own rhythm. Before reading notes with both hands, tap the two rhythms: left hand the lower line, right hand the upper.', { staff: 'B4 B4 B4/2', perc: true, play: true }),
    s('Start slowly. Count out loud; most two-hand slips happen where one hand moves and the other holds.', undefined, tr('R9', { level: 1, bars: 2 })),
  ], [u('R9', 'Two hands, quarters and halves', { level: 1, bars: 2 }), u('R9', 'Two hands with rests', { level: 2, bars: 4 }), u('R9', 'Two hands with eighths', { level: 3, bars: 4 })]),
  L('RH.14', 'rhythm', 6, 'Three against two', [
    s('Three against two: one hand plays triplets while the other plays two eighths in the same beat. Only the first note of each beat lines up. Saying "nice cup of tea" evenly gives the combined pattern: "nice" is both hands, "cup" the triplet hand, "of" the other hand, "tea" the triplet hand.'),
    s('Try it slowly: right hand triplets, left hand eighths.', undefined, tr('R9', { level: 9, bars: 2, tempo: 48 })),
  ], [u('R9', 'Three against two', { level: 9, bars: 2 })]),
];

// ---------------- Score markings (theory). Added after release, so they never hold anything back. ----------------
export const MARKING_LESSONS: Lesson[] = [
  L('2.9', 'theory', 2, 'Loud and soft: dynamics', [
    s('Dynamics tell you how loud to play. They are Italian words, shortened: p for piano (soft) and f for forte (loud). Add m (mezzo) for "moderately", and double the letter for "very".', { staff: '{pp} B4 {p} B4 {mf} B4 {ff} B4' }),
    s('From softest to loudest: pp, p, mp, mf, f, ff. A dynamic lasts until the next one.'),
    s('Gradual changes are written as words or hairpins: cresc. (crescendo) or an opening hairpin means get louder; dim. or decresc., or a closing hairpin, means get softer.', undefined, tr('T13', { sets: ['dyn'] })),
  ], [u('T13', 'Dynamics', { sets: ['dyn'] }), u('T13', 'Dynamics, meaning to marking', { sets: ['dyn'], reverse: true })], { late: true }),
  L('2.10', 'theory', 2, 'Speed words: tempo', [
    s('Tempo words, also Italian, give the speed and often the mood. From slow to fast: Largo, Adagio, Andante (walking pace), Moderato, Allegro, Presto.'),
    s('Changes of speed: rit. (ritardando) means gradually slower, accel. (accelerando) gradually faster, and a tempo means back to the original speed.', undefined, tr('T13', { sets: ['tempo'] })),
  ], [u('T13', 'Tempo words', { sets: ['tempo'] })], { late: true }),
  L('3.10', 'theory', 3, 'Touch: legato, staccato and accents', [
    s('A curve over different notes is a slur: play them smoothly connected (legato). A curve joining two notes of the same pitch is a tie: one longer sound.', { staff: '(C5 B4 A4 G4) G4/2~ G4/2' }),
    s('A dot above or below a note means staccato: short and detached. A wedge (>) is an accent: play that note louder. A line (–) is tenuto: hold it for its full length.', { staff: 'B4! B4! B4> B4_' }),
    s('A fermata, the dot under an arch, means hold the note longer than written, then go on.', { staff: 'B4/4^' }, tr('T13', { sets: ['touch'] })),
  ], [u('T13', 'Touch markings', { sets: ['touch'] })], { late: true }),
  L('4.7', 'theory', 4, 'The road map: repeats, endings, D.C. and D.S.', [
    s('Real pieces do not always run straight through. Repeat signs, a thick bar line with two dots, mean play the section between them twice.', { staff: '|: C5 D5 E5 C5 :|', time: [4, 4] }),
    s('First and second endings: play the music with ending 1 the first time, then repeat, skip ending 1 and play ending 2.'),
    s('D.C. al Fine means go back to the beginning (da capo) and stop at Fine. D.S. al Coda means go back to the sign, play until "To Coda", then jump to the Coda, the closing section. 8va over notes means play them an octave higher.', undefined, tr('T13', { sets: ['map'] })),
  ], [u('T13', 'Road-map signs', { sets: ['map'] }), u('T13', 'All markings', { sets: ['dyn', 'tempo', 'touch', 'map'] })], { late: true }),
];
