#!/usr/bin/env python3
"""MIDI rendered by LilyPond from a Mutopia source -> Learning Music text notation, one staff (MIDI track) at a time.
For pieces ly2txt.py cannot read. Make the MIDI with ly2midi.sh, then:
  mid2txt.py file.midi <bar length in quarter beats> <pickup length> <1 to spell black keys as flats, 0 as sharps> <track>
Onsets are quantised to a twelfth of a beat; notes that cross a bar line are split and tied; grace notes are dropped.
The output still needs checking by hand: enharmonic spelling (B sharp, E sharp...), repeats and alternative endings
(LilyPond writes each ending once), and any bars to cut. Requires the mido package. Every result is then checked by
tests/library.test.ts."""
import mido, sys
from fractions import Fraction as F
SH = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']; FL = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B']
mid = mido.MidiFile(sys.argv[1]); tpb = mid.ticks_per_beat
barlen = F(sys.argv[2]); pick = F(sys.argv[3]); names = FL if sys.argv[4] == '1' else SH
tracks = [int(x) for x in sys.argv[5].split(',')]
b0, b1 = (int(sys.argv[6]), int(sys.argv[7])) if len(sys.argv) > 7 else (None, None)
def nm(m): return names[m % 12] + str(m // 12 - 1)
Q = F(1, 12)
def q(x): return round(x / Q) * Q
DRAW = sorted([F(6), F(4), F(3), F(2), F(3, 2), F(1), F(3, 4), F(1, 2), F(1, 4), F(1, 3), F(2, 3)], reverse=True)
def split(start, d):
    """split a duration into drawable parts not crossing barlines"""
    out = []
    while d > 0:
        pos = (start - pick) % barlen if start >= pick else start - pick + barlen
        room = barlen - pos if start >= pick else pick - start
        take = min(d, room)
        # largest drawable <= take, preferring to align
        for x in DRAW:
            if x <= take: take = x; break
        else: take = d
        out.append(take); start += take; d -= take
    return out
notes = []
for ti in tracks:
    t = 0; on = {}
    for msg in mid.tracks[ti]:
        t += msg.time
        if msg.type == 'note_on' and msg.velocity > 0: on.setdefault(msg.note, []).append(t)
        elif msg.type in ('note_off', 'note_on'):
            if on.get(msg.note): s = on[msg.note].pop(0); notes.append((F(s, tpb), F(t - s, tpb), msg.note))
# drop grace notes (very short)
notes = [n for n in notes if n[1] >= F(1, 6) or q(n[0]) == n[0] and n[1] >= F(1, 4) - F(1,24)]
groups = {}
for s, d, n in notes: groups.setdefault(q(s), []).append((n, q(d)))
on = sorted(groups); end = max(s + max(d for _, d in groups[s]) for s in on)
toks = []; t = F(0)
def emit(pitches, d, start):
    parts = split(start, d)
    for i, p in enumerate(parts):
        if pitches is None: toks.append((start, 'r/%s' % fmt(p)))
        else:
            body = ('[' + ' '.join(nm(x) for x in pitches) + ']') if len(pitches) > 1 else nm(pitches[0])
            toks.append((start, body + ('' if p == 1 else '/' + fmt(p)) + ('~' if i < len(parts) - 1 else '')))
        start += p
def fmt(p):
    if p == F(1, 3): return 't'
    if p == F(2, 3): return 'qt'
    return ('%g' % float(p))
for i, s in enumerate(on):
    if s > t: emit(None, s - t, t); t = s
    nxt = on[i + 1] if i + 1 < len(on) else end
    g = sorted(groups[s]); dur = max(d for _, d in g)
    d = min(dur, nxt - s) if dur > 0 else nxt - s
    if 0 < (nxt - s) - d < F(1, 4): d = nxt - s
    emit([n for n, _ in g], d, s); t = s + d
if pick: toks.insert(0, (F(-1), 'x/%g' % float(barlen - pick)))
# bar lines
out = []; lastbar = None
for s, tok in toks:
    bar = -1 if s < pick else int((s - pick) // barlen)
    if lastbar is not None and bar != lastbar: out.append('|')
    lastbar = bar
    if b0 is None or b0 - 1 <= bar + 1 <= b1 or (bar == -1 and b0 == 0): out.append(tok)
print(' '.join(out).replace('| |', '|').strip('| '))
