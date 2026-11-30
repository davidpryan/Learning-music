// Two reference sections: cheat sheets to look things up, and flash cards to memorise them.
import { useMemo, useState } from 'react';
import { useNav } from '../nav';
import { P, Pitch, midi, pname, pretty, key as mkKey, keyLabel, keyScale, SCALES, scale, QUAL, IVS, ivLong, addInterval, chordTones, allKeys, mulberry, shuffle } from '../music';
import { mk, Passage, parseNotes } from '../passage';
import { MARKINGS, MARK_SETS } from '../content/markings';
import { CELLS } from '../exercises';
import { Score } from '../notation';
import { playSeq, stopAll } from '../audio';
import { get, set, useS } from '../store';
import { Keyboard, KeyMark } from '../ui/Keyboard';
import { TopBar, Icon, Bar, playPassage } from '../ui/common';
import { accompany, ACC_STYLES, STYLE_NAME, STYLE_HOW } from '../leadsheet';
import type { LhStyle } from '../gen';
import { freeP, names, hear, up, LENGTHS, beatsText, WHITE, WHITE_TIP, MAJ, sig, sigNotes, relMinor, STEP_PATTERN, ROOTS12, IV_LIST, FORMULA, percFree, cellText, Face, Deck, DECKS, DAY, CARD_GAPS, keyOf, box, dueCards, deckDue, deckKnown, BLACKS, MIN } from '../content/cards';
export { LENGTHS, DECKS, CARD_GAPS, dueCards, cardsDue, deckKnown } from '../content/cards';

// ---------- cheat sheets ----------
function Row({ left, title, sub, onPlay, stack }: { left?: JSX.Element; title: string; sub?: string; onPlay?: () => void; stack?: boolean }) {
  return <div className={'sheet-row' + (stack ? ' stack' : '')}>{left && <div className="sheet-fig">{left}</div>}<div className="grow"><b>{title}</b>{sub && <><br /><span className="small muted">{sub}</span></>}</div>{onPlay && <button className="iconbtn" aria-label={`Hear ${title}`} onClick={onPlay}><Icon name="playtri" size={16} /></button>}</div>;
}
function LengthSheet() {
  return (
    <div className="col">
      <p className="muted small">Lengths are counted in beats. In 4/4, 3/4 and 2/4 the quarter note gets one beat. Each note has a rest of the same length, shown beside it.</p>
      {LENGTHS.map((l) => <Row key={l.name} left={<Score spec={{ passage: freeP(`B4/${l.code} r/${l.code}`) }} />} title={`${l.name} · ${beatsText(l.beats)}`} sub={`Count: ${l.count}`} />)}
      <div className="card line small"><b>Dots and ties</b><br />A dot adds half of the note's own length: a dotted half is 2 + 1 = 3 beats. A tie joins two notes of the same pitch into one longer sound.</div>
      <div className="card line small"><b>Time signatures</b><br />The top number is how many beats are in each bar; the bottom number is which note gets the beat (4 = quarter, 8 = eighth).<br />2/4: two quarter-note beats · 3/4: three · 4/4: four · 6/8: six eighth notes, felt as two groups of three.</div>
    </div>
  );
}
function KeysSheet() {
  return (
    <div className="col">
      <p className="muted small">The black keys come in groups of two and three. That pattern repeats, and it is how you find every note. Tap a key to hear it.</p>
      <Keyboard lo={60} hi={72} labels />
      {WHITE.map((w) => <Row key={w} title={w} sub={`White key ${WHITE_TIP[w]}`} onPlay={() => hear([midi(P(w + '4'))])} />)}
      {BLACKS.map(([m, s, f]) => <Row key={m} title={`${pretty(s)} or ${pretty(f)}`} sub={`Black key between ${s[0]} and ${f[0]}: a half step above ${s[0]}, a half step below ${f[0]}`} onPlay={() => hear([m])} />)}
      <div className="card line small"><b>Half steps and whole steps</b><br />A half step is the very next key, black or white. A whole step skips one key. E to F and B to C are half steps with no black key between.<br /><b>Middle C</b> (C4) is the C nearest the middle of a piano. Each C starts a new octave number.</div>
    </div>
  );
}
function StaffSheet() {
  return (
    <div className="col">
      <p className="muted small">Notes sit on lines or in spaces. Higher on the staff means higher in pitch, and the letters run A to G and then start again.</p>
      <b>Treble clef (right hand)</b>
      <Row stack left={<Score spec={{ passage: freeP('E4/4 G4/4 B4/4 D5/4 F5/4') }} />} title="Lines: E G B D F" sub="Every Good Boy Does Fine" />
      <Row stack left={<Score spec={{ passage: freeP('F4/4 A4/4 C5/4 E5/4') }} />} title="Spaces: F A C E" sub="They spell FACE" />
      <b>Bass clef (left hand)</b>
      <Row stack left={<Score spec={{ passage: freeP('G2/4 B2/4 D3/4 F3/4 A3/4', { clef: 'bass' }) }} />} title="Lines: G B D F A" sub="Good Boys Do Fine Always" />
      <Row stack left={<Score spec={{ passage: freeP('A2/4 C3/4 E3/4 G3/4', { clef: 'bass' }) }} />} title="Spaces: A C E G" sub="All Cows Eat Grass" />
      <b>Middle C</b>
      <Row stack left={<Score spec={{ passage: freeP('C4/4') }} />} title="One ledger line below the treble staff" sub="The same key as the note one ledger line above the bass staff" />
      <div className="card line small"><b>Landmarks</b><br />The treble clef curls around the G line (G4). The two dots of the bass clef sit either side of the F line (F3). Find those and count up or down by step.</div>
    </div>
  );
}
function ScaleSheet() {
  const [type, setType] = useState('major');
  const tonics = type === 'major' ? MAJ : ['minor', 'harmonic', 'melodic'].includes(type) ? MIN.map((m) => m.replace(/m$/, '')) : ROOTS12;
  const keyed = type === 'major' || type === 'minor';
  return (
    <div className="col">
      <label className="field">Scale type<select value={type} onChange={(e) => setType(e.target.value)}>{Object.entries(SCALES).map(([id, s]) => <option key={id} value={id}>{s.name}</option>)}</select></label>
      {STEP_PATTERN[type] && <div className="card line small"><b>Pattern of steps</b>: {STEP_PATTERN[type]}<br />W is a whole step, H is a half step.</div>}
      {tonics.map((t) => { const ps = scale(P(t + '4'), type); return <Row key={t} title={`${pretty(t)} ${SCALES[type].name.toLowerCase()}: ${names(ps)}`} sub={keyed ? `Key signature: ${sig(type === 'minor' ? t + 'm' : t)}${sigNotes(type === 'minor' ? t + 'm' : t) ? ' (' + sigNotes(type === 'minor' ? t + 'm' : t) + ')' : ''}` : undefined} onPlay={() => { const ms = up(ps); hear([...ms, ms[0] + 12]); }} />; })}
    </div>
  );
}
function SigSheet() {
  return (
    <div className="col">
      <div className="card line small"><b>Order of sharps</b>: F C G D A E B<br /><b>Order of flats</b>: B E A D G C F (the same letters backwards)<br />Sharp keys: the major key is a half step above the last sharp. Flat keys: the major key is the second-to-last flat (one flat is F major).</div>
      {MAJ.map((k) => <Row key={k} left={<Score spec={{ passage: mk('r/4', { key: k }), showTime: false }} />} title={`${keyLabel(k)} · ${keyLabel(relMinor(k))}`} sub={`${sig(k)}${sigNotes(k) ? ': ' + sigNotes(k) : ''}`} />)}
    </div>
  );
}
function IntervalSheet() {
  return (
    <div className="col">
      <p className="muted small">An interval is the distance between two notes. Count letter names for the number (C to E is a 3rd) and half steps for the quality.</p>
      {IV_LIST.map((n) => { const [st, se] = IVS[n], b = addInterval(P('C4'), st, se); return <Row key={n} title={`${ivLong(n)} (${n})`} sub={`${se} half step${se === 1 ? '' : 's'} · C to ${pretty(pname(b))}`} onPlay={() => hear([60, midi(b)])} />; })}
    </div>
  );
}
function ChordSheet() {
  const k = mkKey('C'), sc = keyScale(k), RN = ['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°'], Q = ['maj', 'min', 'min', 'maj', 'maj', 'min', 'dim'];
  return (
    <div className="col">
      <p className="muted small">A chord is built by stacking 3rds on a root. The numbers are scale degrees of the root's major scale.</p>
      {Object.entries(QUAL).map(([id, q]) => { const ps = chordTones(P('C4'), id); return <Row key={id} title={`${q.name} · C${q.sym}`} sub={`${FORMULA[id]} · ${names(ps)}`} onPlay={() => hear(up(ps), true)} />; })}
      <b>Chords in a major key</b>
      <div className="card line small">Upper-case numerals are major, lower-case are minor, ° is diminished. In C major:<br />{RN.map((r, i) => `${r} = ${pretty(pname(sc[i]))}${QUAL[Q[i]].sym}`).join(' · ')}</div>
    </div>
  );
}
function MarkingSheet() {
  return (
    <div className="col">
      <p className="muted small">The markings printed on piano music, and what they ask you to do.</p>
      {(Object.keys(MARK_SETS) as (keyof typeof MARK_SETS)[]).map((set) => (
        <div key={set} className="col" style={{ gap: 0 }}>
          <b>{MARK_SETS[set]}</b>
          {MARKINGS.filter((m) => m.set === set).map((m) => <Row key={m.id} left={m.staff ? <Score spec={{ passage: { ...mk('r'), free: true, staves: [{ clef: 'treble', notes: parseNotes(m.staff) }] } }} /> : <span className="bold" style={{ fontStyle: set === 'dyn' || set === 'tempo' ? 'italic' : undefined }}>{m.sym}</span>} title={m.name} sub={m.meaning} />)}
        </div>
      ))}
    </div>
  );
}
function CellSheet() {
  return (
    <div className="col">
      <p className="muted small">The ways to fill one beat, each read as a single word. Count the bracketed parts silently.</p>
      {CELLS.map((c) => <Row key={c.id} left={<Score spec={{ passage: percFree(cellText(c.d)), showTime: false }} />} title={c.count} sub={c.d.some((x) => x < 0) ? 'starts or is all silence' : `${c.d.length} note${c.d.length > 1 ? 's' : ''} in the beat`} />)}
    </div>
  );
}
const SHEETS: [string, string, () => JSX.Element][] = [['lengths', 'Note and rest lengths', LengthSheet], ['cells', 'Rhythm cells (one beat)', CellSheet], ['markings', 'Markings: dynamics, tempo, touch, repeats', MarkingSheet], ['keys', 'Keys on the keyboard', KeysSheet], ['staff', 'Notes on the staff', StaffSheet], ['scales', 'Notes in every scale', ScaleSheet], ['sigs', 'Key signatures', SigSheet], ['intervals', 'Intervals', IntervalSheet], ['chords', 'Chords', ChordSheet]];
SHEETS.push(['lh', 'Left-hand patterns', LhSheet]);
function LhSheet() {
  const ex = (style: LhStyle): Passage => { const time: [number, number] = style === 'waltz' ? [3, 4] : [4, 4], bl = time[0]; return accompany(mkKey('C'), parseNotes(`E4/${bl}:C D4/${bl}:G`), [[0], [4], [0]], time, 72, style); };
  return (
    <div className="col">
      <p className="muted small">A chord symbol holds until the next one. C = C major · Cm = C minor · C7 = C major with a flat 7th · Cmaj7 = with a major 7th · C° = diminished.</p>
      {ACC_STYLES.map((st) => <Row key={st} stack left={<Score spec={{ passage: ex(st) }} />} title={STYLE_NAME[st]} sub={STYLE_HOW[st]} onPlay={() => { stopAll(); playPassage(ex(st)); }} />)}
    </div>
  );
}
export function CheatSheets() {
  const nav = useNav(); const [tab, setTab] = useState('lengths'); const T = SHEETS.find((t) => t[0] === tab)![2];
  return (
    <><TopBar title="Cheat sheets" sub="Look it up" onBack={nav.back} /><main className="main col">
      <label className="field">Topic<select value={tab} onChange={(e) => { stopAll(); setTab(e.target.value); }}>{SHEETS.map((t) => <option key={t[0]} value={t[0]}>{t[1]}</option>)}</select></label>
      <T />
      <button className="btn" onClick={() => nav.go({ n: 'cards' })}>Memorise these with flash cards</button>
    </main></>
  );
}


function FaceView({ f }: { f: Face }) {
  const lo = f.kb ? Math.min(60, Math.floor(Math.min(...f.kb) / 12) * 12) : 60, hi = f.kb ? Math.max(72, Math.ceil((Math.max(...f.kb) + 1) / 12) * 12) : 72;
  return (
    <div className="col" style={{ gap: 8 }}>
      {f.text && <div className="fc-text">{f.text}</div>}
      {f.sub && <div className="muted">{f.sub}</div>}
      {f.score && <div className="fc-score"><Score spec={{ passage: f.score, showTime: f.showTime }} /></div>}
      {f.kb && <Keyboard lo={lo} hi={hi} marks={Object.fromEntries(f.kb.map((m) => [m, 'accent' as KeyMark]))} labels={false} display short />}
    </div>
  );
}
function Study({ deck, onExit }: { deck: Deck; onExit: () => void }) {
  // weakest cards first, shuffled within each box
  const first = useMemo(() => shuffle(mulberry(Date.now() & 0xffff), deck.cards).sort((a, b) => (get().cards[keyOf(deck, a)] ?? 0) - (get().cards[keyOf(deck, b)] ?? 0)).map((c) => c.id), [deck.id]);
  const [queue, setQueue] = useState(first), [flipped, setFlipped] = useState(false), [missed, setMissed] = useState<string[]>([]), [round, setRound] = useState(0);
  const s = useS(); const card = deck.cards.find((c) => c.id === queue[0]);
  const mark = (ok: boolean) => {
    if (!card) return; stopAll();
    set((st) => { st.cards = st.cards ?? {}; st.cardDue = st.cardDue ?? {}; const k = keyOf(deck, card), b = ok ? Math.min(CARD_GAPS.length - 1, (st.cards[k] ?? 0) + 1) : 0; st.cards[k] = b; st.cardDue[k] = Date.now() + CARD_GAPS[b] * DAY; });
    if (!ok && !missed.includes(card.id)) setMissed([...missed, card.id]);
    const rest = queue.slice(1); if (!ok) rest.splice(Math.min(3, rest.length), 0, card.id); // a missed card comes back after a few others
    setQueue(rest); setFlipped(false);
  };
  const again = (ids: string[]) => { setQueue(ids); setMissed([]); setFlipped(false); setRound(round + 1); };
  const mixed = deck.id === 'due', total = deck.cards.length, known = mixed ? total - queue.length : deckKnown(s, deck);
  return (
    <><TopBar title={deck.name} sub={mixed ? `${known} of ${total} reviewed` : `${known} of ${total} known`} onBack={onExit} /><main className="main col">
      <Bar v={known / total} />
      {card ? <>
        <div className="small muted">{queue.length} to go</div>
        {/* front and back share one box of fixed minimum height, so the buttons below do not jump when the card turns */}
        <div className="flashcard" key={`${round}-${card.id}`} role="group" aria-label={flipped ? 'Answer' : 'Question'}>
          <FaceView f={card.front.score || card.front.kb || !flipped ? card.front : { text: card.front.text }} />
          {flipped && <><hr /><FaceView f={{ ...card.back, kb: card.front.kb ? undefined : card.back.kb }} /></>}
        </div>
        {!flipped ? <button className="btn primary big" onClick={() => setFlipped(true)}>Show answer</button>
          : <div className="row"><button className="btn grow big" onClick={() => mark(false)}>Again</button>{card.back.play && <button className="btn big" style={{ flex: '0 0 60px', padding: 0 }} aria-label="Hear it" onClick={() => hear(card.back.play!, card.back.chord)}><Icon name="playtri" size={16} /></button>}<button className="btn primary grow big" onClick={() => mark(true)}>Got it</button></div>}
        <div className="small muted center">Say the answer to yourself first, then check. Be honest: "Again" brings the card back in a moment.</div>
      </> : <div className="col center" style={{ paddingTop: 16 }}>
        <h1>Deck done</h1>
        <p className="muted">{missed.length ? `${missed.length} card${missed.length > 1 ? 's' : ''} needed another look.` : 'Every card right first time.'} {mixed ? 'Each card comes back after a longer gap every time you know it.' : `${known} of ${total} known.`}</p>
        {missed.length > 0 && <button className="btn primary big" onClick={() => again(missed)}>Go over the {missed.length} I missed</button>}
        {!mixed && <button className="btn big" onClick={() => again(shuffle(mulberry(Date.now() & 0xffff), deck.cards).map((c) => c.id))}>Whole deck again</button>}
        <button className="btn ghost" onClick={onExit}>Choose another deck</button>
      </div>}
    </main></>
  );
}
export function FlashCards() {
  const nav = useNav(), s = useS(); const [deck, setDeck] = useState<string | null>(null);
  const due = useMemo(() => dueCards(get()), [deck]);
  const d = deck === 'due' ? { id: 'due', name: 'Cards due today', blurb: '', cards: due } : DECKS.find((x) => x.id === deck);
  if (d) return <Study deck={d} onExit={() => { stopAll(); setDeck(null); }} />;
  return (
    <><TopBar title="Flash cards" sub="Memorise the basics" onBack={nav.back} /><main className="main col">
      <p className="muted small">Pick a deck. Cards you get right twice running count as known. Each card then comes back after a longer and longer gap (a day, 3 days, a week, and so on); a miss starts it again.</p>
      {due.length > 0 && <button className="btn primary big" onClick={() => setDeck('due')}>Review {due.length} card{due.length > 1 ? 's' : ''} due today</button>}
      {DECKS.map((x) => { const k = deckKnown(s, x); return (
        <button key={x.id} className="node" onClick={() => setDeck(x.id)}><span className="grow"><b>{x.name}</b><br /><span className="small muted">{x.blurb}</span><Bar v={k / x.cards.length} /></span><span style={{ textAlign: 'right', flex: '0 0 auto' }}><span className={'chip' + (k ? ' accent' : '')}>{k}/{x.cards.length}</span>{deckDue(s, x) > 0 && <><br /><span className="small muted">{deckDue(s, x)} due</span></>}</span></button>); })}
      <button className="btn" onClick={() => nav.go({ n: 'sheets' })}>Look things up in the cheat sheets</button>
    </main></>
  );
}
