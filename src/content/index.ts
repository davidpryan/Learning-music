import { THEORY_A } from './theory1';
import { THEORY_B } from './theory2';
import { READING, EAR } from './tracks';
import { RHYTHM, MARKING_LESSONS } from './rhythm';
import type { Lesson } from './types';
/** The music lessons. Synth mode's 103 lessons are added by addLessons when its bundle loads. */
// theory lessons stay in level order; the late markings lessons go at the end of their levels
const byLevel = (ls: Lesson[]) => ls.map((l, i) => [l, i] as const).sort((a, b) => a[0].level - b[0].level || a[1] - b[1]).map((x) => x[0]);
export const LESSONS: Lesson[] = [...byLevel([...THEORY_A, ...THEORY_B, ...MARKING_LESSONS]), ...RHYTHM, ...READING, ...EAR];
export const LESSON_BY_ID: Record<string, Lesson> = Object.fromEntries(LESSONS.map((l) => [l.id, l]));
export function addLessons(ls: Lesson[]) { for (const l of ls) if (!LESSON_BY_ID[l.id]) { LESSONS.push(l); LESSON_BY_ID[l.id] = l; } }
/** The music tracks. Synth mode has one track of its own. */
export const TRACKS = ['theory', 'rhythm', 'reading', 'ear'] as const;
export const ALL_TRACKS = ['theory', 'rhythm', 'reading', 'ear', 'synth'] as const;
export type Track = (typeof ALL_TRACKS)[number];
export type Mode = 'music' | 'synth';
export const modeTracks = (m: Mode): readonly Track[] => (m === 'synth' ? ['synth'] : TRACKS);
export const TRACK_NAME: Record<Track, string> = { theory: 'Theory', rhythm: 'Rhythm', reading: 'Reading', ear: 'Ear', synth: 'Synth' };
export const LEVEL_NAME: Record<Track, string[]> = {
  theory: ['', 'Sound and the staff', 'Rhythm', 'Scales and keys', 'Intervals', 'Chords', 'Harmony in a key', 'Progressions and voice leading', 'Beyond the key'],
  rhythm: ['', 'Feel the pulse', 'Beat cells', 'Inner pulse', 'Triplets and swing', 'Compound and cut time', 'Two hands'],
  reading: ['', 'Landmarks', 'Steps and skips', 'Rhythm', 'Five-finger positions', 'Keys and looking ahead', 'Hands together', 'Chords', 'Lead sheets'],
  ear: ['', 'Matching pitch', 'The tonic', 'Scale degrees and rhythm', 'Intervals', 'Chord colour', 'Chord function', 'Cadences and progressions', 'Songs by ear'],
  synth: ['', 'Sound itself', 'Oscillators', 'Filters', 'Amp envelope', 'Shaping over time', 'LFOs', 'Voices and playing', 'Effects', 'Recipes', 'New ways to make tone', 'Other engines', 'Any synth, any sound'],
};
export type { Lesson };
