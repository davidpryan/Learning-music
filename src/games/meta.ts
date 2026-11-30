// What the Home, Play and session screens need to know about the games, without loading the games themselves.
import { get, dayKey } from '../store';
import { gameReady } from '../sched';
import { hashStr } from '../music';

export const GAMES = [
  { id: 'rush', name: 'Chord Builder Rush', track: 'theory', blurb: '60 seconds of chords, intervals, keys or numerals.' },
  { id: 'quest', name: 'Key Quest', track: 'theory', blurb: 'Claim every key on the circle of fifths.' },
  { id: 'boss', name: 'Theory Boss', track: 'theory', blurb: '15 mixed questions, 3 lives, one boss per level.' },
  { id: 'runner', name: 'Staff Runner', track: 'reading', blurb: 'Play each note before it crosses the line.' },
  { id: 'rhythm', name: 'Rhythm Tap', track: 'rhythm', blurb: '40 stages of rhythms to tap in time.' },
  { id: 'road', name: 'Open Road', track: 'reading', blurb: 'Endless unseen phrases. How long can you keep going?' },
  { id: 'echo', name: 'Echo', track: 'ear', blurb: 'Call and response. The melody grows a note each round.' },
  { id: 'dash', name: 'Degree Dash', track: 'ear', blurb: '60 seconds by ear: degrees, intervals, chord colour or function.' },
  { id: 'detective', name: 'Progression Detective', track: 'ear', blurb: '60 cases. Work out the four chords.' },
] as const;
/** Today's challenge, drawn only from games that cover something already learned. Null until the first such game opens. */
export function dailyChallenge(): { id: string; name: string; seed: number } | null { const s = get(), pool = ['rush', 'dash', 'runner', 'echo', 'road', 'rhythm'].filter((g) => gameReady(s, g)); if (!pool.length) return null; const seed = hashStr(dayKey()); const id = pool[seed % pool.length]; return { id, name: GAMES.find((g) => g.id === id)!.name, seed }; }
/** Stars earned and available per game, for the Play screen. */
export function gameStars(s: { stars: Record<string, number>; keyQuest: string[] }, id: string): [number, number] {
  const sum = (prefix: string) => Object.entries(s.stars).filter(([k]) => k.startsWith(prefix)).reduce((a, [, v]) => a + v, 0);
  switch (id) {
    case 'rush': return [sum('rush:'), 36]; case 'dash': return [sum('dash:'), 36]; case 'quest': return [s.keyQuest.length, 24]; case 'boss': return [sum('boss:'), 24];
    case 'runner': return [sum('runner:'), 9]; case 'rhythm': return [sum('rhythm:'), 120]; case 'road': return [sum('road:'), 15]; case 'echo': return [sum('echo:'), 9]; default: return [sum('detective:'), 180];
  }
}
