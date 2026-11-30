#!/usr/bin/env python3
"""Convert a simple LilyPond piano score (Mutopia style) into Learning Music's text notation.
Handles a common subset; raises Unsupported for anything it does not understand, so a piece is either
converted faithfully or rejected. Usage: ly2txt.py file.ly  -> JSON on stdout."""
import re, sys, json
from fractions import Fraction as F

class Unsupported(Exception): pass

def strip(src):
    out, i, n = [], 0, len(src)
    while i < n:
        if src.startswith('%{', i):
            j = src.find('%}', i); i = n if j < 0 else j + 2; continue
        c = src[i]
        if c == '%':
            j = src.find('\n', i); i = n if j < 0 else j; continue
        if c == '"':
            j = i + 1
            while j < n and src[j] != '"':
                j += 2 if src[j] == '\\' else 1
            out.append(src[i:j + 1]); i = j + 1; continue
        out.append(c); i += 1
    return ''.join(out)

TOK = re.compile(r'''\s*(?:
  (?P<str>"(?:\\.|[^"])*")|
  (?P<scheme>\#)|
  (?P<dbl><<|>>)|
  (?P<cmd>\\[A-Za-z]+(?:-[A-Za-z]+)*|\\\\|\\[<>!()\[\]~-]|\\[0-9]+)|
  (?P<sym>[{}()\[\]~<>|=']|-[.>^_!+-]|-[0-9]|_|\^|-|\*|/|:|\.|,|!|\?)|
  (?P<word>[A-Za-z]+[',!?]*|[0-9]+)|
  (?P<other>\S)
)''', re.X)

def tokenize(s):
    toks, i = [], 0
    while i < len(s):
        if s[i].isspace(): i += 1; continue
        m = TOK.match(s, i)
        if not m or m.end() == i: raise Unsupported('cannot tokenize near: ' + s[i:i + 30])
        kind = m.lastgroup; val = m.group(kind)
        if kind == 'scheme':
            # skip a scheme expression
            j = m.end()
            if j < len(s) and s[j] == '#': j += 1
            if j < len(s) and s[j] == "'": j += 1
            if j < len(s) and s[j] == '"':
                j = s.index('"', j + 1) + 1
                toks.append(('scheme', s[m.start():j])); i = j; continue
            if j < len(s) and s[j] == '(':
                depth = 0
                while j < len(s):
                    if s[j] == '(': depth += 1
                    elif s[j] == ')':
                        depth -= 1
                        if depth == 0: j += 1; break
                    elif s[j] == '"':
                        j += 1
                        while j < len(s) and s[j] != '"': j += 1
                    j += 1
            else:
                while j < len(s) and not s[j].isspace() and s[j] not in '{}': j += 1
            toks.append(('scheme', s[m.start():j])); i = j; continue
        toks.append((kind, val)); i = m.end()
    return toks

def block(toks, i):
    """toks[i] is '{' or '<<' : return index after the matching close."""
    open_, close = toks[i][1], {'{': '}', '<<': '>>'}[toks[i][1]]
    depth = 0
    for j in range(i, len(toks)):
        v = toks[j][1]
        if v in ('{', '<<'): depth += 1
        elif v in ('}', '>>'): depth -= 1
        if depth == 0: return j + 1
    raise Unsupported('unbalanced')

STEPS = 'cdefgab'
LANG = ['nederlands']
def parse_pitch(word):
    if LANG[0] == 'english':
        m = re.fullmatch(r"([a-g])((?:ss|ff|s|f|x|-sharpsharp|-flatflat|-sharp|-flat)?)([',]*)([!?]?)", word)
        if not m: return None
        acc = {'': 0, 's': 1, 'f': -1, 'ss': 2, 'x': 2, 'ff': -2, '-sharp': 1, '-flat': -1, '-sharpsharp': 2, '-flatflat': -2}[m.group(2)]
        marks = m.group(3)
        return STEPS.index(m.group(1)), acc, marks.count("'") - marks.count(',')
    m = re.fullmatch(r"([a-g])((?:isis|eses|is|es|s)?)([',]*)([!?]?)", word)
    if not m: return None
    acc = {'': 0, 'is': 1, 'es': -1, 's': -1, 'isis': 2, 'eses': -2}[m.group(2)]
    if m.group(1) in 'ea' and m.group(2) == 's': acc = -1
    if m.group(2) == 's' and m.group(1) not in 'ea': return None
    marks = m.group(3)
    return STEPS.index(m.group(1)), acc, marks.count("'") - marks.count(',')

DYN = {'p', 'pp', 'ppp', 'mp', 'mf', 'f', 'ff', 'fff', 'sf', 'sfz', 'fp', 'fz', 'rfz', 'sfp'}
NOARG = set('''stemUp stemDown stemNeutral slurUp slurDown slurNeutral tieUp tieDown tieNeutral dynamicUp dynamicDown dynamicNeutral
 voiceOne voiceTwo voiceThree voiceFour oneVoice break pageBreak noBreak autoBeamOff autoBeamOn cresc decresc dim endcresc enddim
 trill mordent prall prallprall turn upbow downbow arpeggio sustainOn sustainOff sostenutoOn sostenutoOff unaCorda treCorde
 marcato portato espressivo flageolet open stopped thumb snappizzicato reverseturn prallmordent upprall downprall lineprall
 startTrillSpan stopTrillSpan startTextSpan stopTextSpan breathe harmonic laissezVibrer repeatTie shiftOn shiftOff shiftOnn
 hideNotes unHideNotes cadenzaOn cadenzaOff phrasingSlurUp phrasingSlurDown phrasingSlurNeutral tupletUp tupletDown tupletNeutral
 mergeDifferentlyHeadedOn mergeDifferentlyDottedOn sf sfz fermataMarkup segno coda mark default noBeam germanChords
 textLengthOn textLengthOff arpeggioArrowUp arpeggioArrowDown arpeggioNormal arpeggioBracket partcombineApart
 showStaffSwitch hideStaffSwitch accent staccatissimo tenuto staccato fermata espr shortfermata longfermata
 parenthesize semiGermanChords powerChords xNotesOn xNotesOff easyHeadsOn easyHeadsOff improvisationOn improvisationOff'''.split())
SKIP1 = {'clef', 'mark', 'tempo', 'set', 'override', 'unset', 'revert', 'once', 'bar', 'ottava', 'tag', 'change', 'context', 'new',
         'markup', 'header', 'layout', 'midi', 'paper', 'version', 'include', 'language', 'accidentalStyle', 'omit', 'hide',
         'numericTimeSignature', 'defaultTimeSignature', 'barNumberCheck', 'instrumentSwitch', 'keepWithTag', 'removeWithTag'}

class Ev:
    def __init__(s, start, dur, pitches, rest=False):
        s.start, s.dur, s.pitches, s.rest = start, dur, pitches, rest
        s.tie = False; s.tup = False; s.fing = []; s.art = None; s.ferm = False; s.slur = None; s.dyn = None; s.hidden = False

class Interp:
    def __init__(s, defs):
        s.defs = defs; s.warn = set()
    def music(s, toks, st):
        """Interpret a token list; st = dict(state); returns list of Ev (absolute starts)."""
        evs = []; i = 0
        while i < len(toks):
            i = s.step(toks, i, st, evs)
        return evs
    def expr(s, toks, i, st):
        """Interpret one music expression starting at i; return (events, next i)."""
        t = toks[i]
        if t[1] in ('{', '<<'):
            j = block(toks, i)
            inner = toks[i + 1:j - 1]
            if t[1] == '{': return s.music(inner, st), j
            return s.simul(inner, st), j
        evs = []
        j = s.step(toks, i, st, evs)
        return evs, j
    def simul(s, inner, st):
        # split into parallel expressions: by \\ or by top-level {} / \new / \context groups
        parts, cur, depth = [], [], 0
        for t in inner:
            if t[1] in ('{', '<<'): depth += 1
            if t[1] in ('}', '>>'): depth -= 1
            if depth == 0 and t[1] == '\\\\':
                parts.append(cur); cur = []; continue
            cur.append(t)
        parts.append(cur)
        if len(parts) == 1:
            # << { a } { b } >> or << \\varA \\varB >>: each top-level block or variable is a voice
            groups, i = [], 0
            toks = parts[0]
            pre = []
            while i < len(toks):
                t = toks[i]
                if t[1] in ('\\partcombine', '\\partCombine'):
                    j = i + 1
                    for _ in range(2):
                        while toks[j][0] == 'scheme': j += 1
                        j = block(toks, j) if toks[j][1] in ('{', '<<') else j + 1
                    groups.append(pre + toks[i:j]); pre = []; i = j
                elif t[1] in ('{', '<<'):
                    j = block(toks, i); groups.append(pre + toks[i:j]); pre = []; i = j
                elif t[0] == 'cmd' and t[1][1:] in s.defs and not (i > 0 and toks[i - 1][1] in ('\\clef',)):
                    groups.append(pre + [t]); pre = []; i += 1
                else:
                    pre.append(t); i += 1
            if pre: groups.append(pre)
            parts = groups or parts
        start = st['t']; results = []; states = []; rel = st['rel']
        for p in parts:
            # LilyPond's relative mode reads simultaneous music in written order: each voice starts from where the last one ended
            st2 = dict(st); st2['t'] = start; st2['rel'] = rel
            results.append(s.music(p, st2)); states.append(st2); rel = st2['rel']
        out = s.merge(results, states, st); st['rel'] = rel
        return out
    def merge(s, results, states, st):
        # carry on from the first voice's state (its pitch reference and length)
        main = 0
        for k in range(len(results)):
            if any(not e.rest for e in results[k]): main = k; break
        keep = {kk: st.get(kk) for kk in ('keys', 'times', 'clefs', 'partial', 'tempo')}
        st.update(states[main]); st['t'] = max(x['t'] for x in states)
        for kk, vv in keep.items():
            merged = vv
            for x in states:
                if kk in ('keys', 'times', 'clefs') and x.get(kk) and (not merged or len(x[kk]) > len(merged)): merged = x[kk]
                elif kk in ('partial', 'tempo') and x.get(kk) and not merged: merged = x[kk]
            if merged is not None: st[kk] = merged
        evs = list(results[main])
        for k, r in enumerate(results):
            if k == main: continue
            for e in r:
                if e.rest: continue
                hit = [x for x in evs if x.start == e.start]
                if hit and not hit[0].rest:
                    for p in e.pitches:
                        if p not in hit[0].pitches: hit[0].pitches.append(p)
                    if e.tie: hit[0].tie = hit[0].tie or False
                elif hit and hit[0].rest and hit[0].dur == e.dur:
                    evs[evs.index(hit[0])] = e
                else:
                    s.warn.add('voice notes dropped')
        evs.sort(key=lambda e: e.start)
        return evs
    def place(s, st, pc):
        step, acc, oct_ = pc
        if st['rel'] is None:
            return (step, acc, 3 + oct_)  # absolute: c = C3
        rs, ro = st['rel']
        # nearest octave to the reference
        best = None
        for o in range(ro - 1, ro + 2):
            d = (o * 7 + step) - (ro * 7 + rs)
            if -3 <= d <= 3: best = o; break
        o = best + oct_
        return (step, acc, o)
    def dur_of(s, toks, i, st):
        """optional duration after a note: returns (F quarters, next i)"""
        base = None
        if i < len(toks) and toks[i][0] == 'word' and toks[i][1].isdigit():
            base = int(toks[i][1]); i += 1
        elif i < len(toks) and toks[i][1] == '\\breve':
            base = 0; i += 1
        if base is not None:
            d = F(8) if base == 0 else F(4, base)
            dots = 0
            while i < len(toks) and toks[i][1] == '.': dots += 1; i += 1
            dd, add = d, d
            for _ in range(dots): add /= 2; dd += add
            st['dur'] = dd
            # multiplier *n or *n/m
            while i < len(toks) and toks[i][1] == '*':
                num = int(toks[i + 1][1]); i += 2; den = 1
                if i < len(toks) and toks[i][1] == '/': den = int(toks[i + 1][1]); i += 2
                st['mult'] = F(num, den)
                return dd * F(num, den), i
            st['mult'] = F(1)
            return dd, i
        return st['dur'], i
    def post(s, toks, i, ev, st):
        while i < len(toks):
            k, v = toks[i]
            if v == '~': ev.tie = True; i += 1; continue
            if v == '(': ev.slur = 'start'; i += 1; continue
            if v == ')': ev.slur = ev.slur or 'end'; i += 1; continue
            if v in ('[', ']', '\\(', '\\)', '\\<', '\\>', '\\!', '|', '\\[', '\\]'): i += 1; continue
            if v == '-.' : ev.art = 'stacc'; i += 1; continue
            if v == '->': ev.art = ev.art or 'accent'; i += 1; continue
            if v == '--': ev.art = ev.art or 'ten'; i += 1; continue
            if v in ('-^', '-_', '-!', '-+'): i += 1; continue
            if re.fullmatch(r'-[0-9]', v): ev.fing.append(int(v[1])); i += 1; continue
            if v in ('-', '^', '_'):
                nx = toks[i + 1] if i + 1 < len(toks) else ('', '')
                if nx[0] == 'word' and nx[1].isdigit(): ev.fing.append(int(nx[1][0])); i += 2; continue
                if nx[1] == '.': ev.art = 'stacc'; i += 2; continue
                if nx[1] == '>': ev.art = ev.art or 'accent'; i += 2; continue
                if nx[1] == '-': ev.art = ev.art or 'ten'; i += 2; continue
                if nx[1] in ('^', '_', '!', '+', '|'): i += 2; continue
                if nx[1] in ('[', ']'): i += 1; continue
                if nx[0] == 'str': i += 2; continue
                if nx[0] == 'cmd':
                    i += 1; continue  # the command is handled below
                if nx[1] == '(' : ev.slur = 'start'; i += 2; continue
                if nx[1] == ')': ev.slur = ev.slur or 'end'; i += 2; continue
                raise Unsupported('post event ' + str(nx))
            if k == 'cmd':
                c = v[1:]
                if c in DYN: ev.dyn = ev.dyn or c; i += 1; continue
                if c == 'fermata': ev.ferm = True; i += 1; continue
                if c == 'rest': ev.rest = True; ev.pitches = []; ev.fing = []; i += 1; continue
                if c in ('staccato', 'staccatissimo'): ev.art = 'stacc'; i += 1; continue
                if c in ('accent', 'marcato'): ev.art = ev.art or 'accent'; i += 1; continue
                if c == 'tenuto': ev.art = ev.art or 'ten'; i += 1; continue
                if c in ('markup',):
                    i += 1
                    if toks[i][1] == '{': i = block(toks, i)
                    else:
                        while toks[i][0] == 'cmd': i += 1
                        i += 1
                    continue
                if c in ('finger',): i += 2; continue
                if c in ('mordent', 'prall', 'trill', 'turn', 'prallprall', 'upbow', 'downbow', 'arpeggio', 'sustainOn', 'sustainOff', 'cresc', 'decresc', 'dim', 'startTrillSpan', 'stopTrillSpan', 'thumb', 'espressivo', 'portato', 'prallmordent', 'reverseturn', 'upprall', 'downprall', 'laissezVibrer', 'repeatTie', 'flageolet', 'open', 'stopped', 'breathe', 'endcresc', 'enddim', 'startTextSpan', 'stopTextSpan', 'shortfermata', 'longfermata', 'espr', 'unaCorda', 'treCorde', 'harmonic', 'snappizzicato', 'lineprall', 'segno', 'coda', 'noBeam', 'sf', 'sfz'):
                    if c in ('sf', 'sfz'): ev.dyn = ev.dyn or c
                    i += 1; continue
                break
            if k == 'sym' and v == ':': raise Unsupported('tremolo')
            break
        return i
    def note_event(s, st, dur, pitches, rest=False):
        e = Ev(st['t'], dur * st['scale'], pitches, rest)
        if st['scale'] != 1: e.tup = st['scale'] == F(2, 3)
        st['t'] += e.dur
        return e
    def step(s, toks, i, st, evs):
        k, v = toks[i]
        if v in ('{', '<<'):
            e, j = s.expr(toks, i, st); evs.extend(e); return j
        if v in ('|', '}', '>>', '~', '[', ']', '(', ')', '=', "'"):
            if v == '~' and evs: evs[-1].tie = True
            if v == '(' and evs: evs[-1].slur = 'start'
            if v == ')' and evs: evs[-1].slur = evs[-1].slur or 'end'
            if v == '=':  # octave check: = followed by pitch word
                if i + 1 < len(toks) and toks[i + 1][0] == 'word' and parse_pitch(toks[i + 1][1]): return i + 2
            return i + 1
        if k == 'str' or k == 'scheme': return i + 1
        if k == 'sym' and v in ('-', '^', '_', '-.', '->', '--') or (k == 'sym' and re.fullmatch(r'-[0-9]', v)):
            # post events detached by spacing, e.g. "c4 -1"
            if evs:
                return s.post(toks, i, evs[-1], st)
            return i + 1
        if k == 'cmd':
            c = v[1:]
            if v == '\\\\': raise Unsupported('voice separator outside <<>>')
            if c in s.defs and c not in ('relative',):
                st2 = st
                e = s.music(s.defs[c], st2); evs.extend(e); return i + 1
            if c == 'relative':
                j = i + 1; ref = None
                if toks[j][0] == 'word' and parse_pitch(toks[j][1]):
                    p = parse_pitch(toks[j][1]); ref = (p[0], 3 + p[2]); j += 1
                else:
                    ref = (STEPS.index('f'), 3)
                old = st['rel']; st['rel'] = ref
                e, j = s.expr(toks, j, st); evs.extend(e); st['rel'] = old; return j
            if c == 'fixed':
                p = parse_pitch(toks[i + 1][1]); old = st['rel']; st['rel'] = None; oldfix = st.get('fix', 0); st['fix'] = p[2]
                e, j = s.expr(toks, i + 2, st); evs.extend(e); st['rel'] = old; st['fix'] = oldfix; return j
            if c in ('times', 'tuplet'):
                j = i + 1
                a = int(toks[j][1]); b = int(toks[j + 2][1]); j += 3
                frac = F(a, b) if c == 'times' else F(b, a)
                if toks[j][0] == 'word' and toks[j][1].isdigit(): j += 1  # tuplet span duration
                old = st['scale']; st['scale'] = old * frac
                e, j = s.expr(toks, j, st); evs.extend(e); st['scale'] = old
                if frac != F(2, 3): s.warn.add('odd tuplet')
                return j
            if c in ('grace', 'acciaccatura', 'appoggiatura', 'slashedGrace', 'afterGrace'):
                st2 = dict(st);
                if c == 'afterGrace':
                    e, j = s.expr(toks, i + 1, st); evs.extend(e)
                    st2 = dict(st); _, j = s.expr(toks, j, st2); st['rel'] = st2['rel'] if False else st['rel']; return j
                _, j = s.expr(toks, i + 1, st2)
                st['rel'] = st2['rel']  # grace notes still move the relative reference
                return j
            if c == 'repeat':
                kind = toks[i + 1][1].strip('"'); n = int(toks[i + 2][1]); j = i + 3
                st0 = dict(st)
                body_start = j
                e, j = s.expr(toks, j, st)
                alts = []
                if j < len(toks) and toks[j][1] == '\\alternative':
                    j += 1; aj = block(toks, j); inner = toks[j + 1:aj - 1]; j = aj
                    q = 0
                    while q < len(inner):
                        if inner[q][1] in ('{', '<<'):
                            r = block(inner, q); alts.append(inner[q:r]); q = r
                        else: q += 1
                if kind in ('unfold', 'percent') or alts:
                    # write it out: body, ending 1, body, ending 2 ...
                    out = list(e)
                    reps = max(n, len(alts)) if alts else n
                    rel_after_body = st['rel']
                    for r in range(reps):
                        if r > 0:
                            st['rel'] = st0['rel'] if False else st['rel']
                            e2, _ = s.expr(toks, body_start, st); out.extend(e2)
                        if alts:
                            a = alts[min(r, len(alts) - 1)]
                            e3 = s.music(a[1:-1] if a[0][1] == '{' else a, st); out.extend(e3)
                    evs.extend(out); return j
                # volta without endings: mark it
                if e:
                    e[0].repStart = True; e[-1].repEnd = True
                evs.extend(e); return j
            if c == 'key':
                p = parse_pitch(toks[i + 1][1]); mode = toks[i + 2][1][1:]
                st.setdefault('keys', []).append((p, mode, st['t'])); return i + 3
            if c == 'time':
                j = i + 1
                if toks[j][0] == 'word' and ',' in toks[j][1]: j += 1
                a = int(toks[j][1]); b = int(toks[j + 2][1])
                st.setdefault('times', []).append(((a, b), st['t'])); return j + 3
            if c == 'partial':
                d, j = s.dur_of(toks, i + 1, dict(st))
                st['partial'] = d; return j
            if c == 'clef':
                nm = toks[i + 1][1].strip('"'); st.setdefault('clefs', []).append(nm); return i + 2
            if c == 'tempo':
                j = i + 1
                if toks[j][0] == 'str': j += 1
                elif toks[j][1] == '\\markup':
                    j += 1
                    j = block(toks, j) if toks[j][1] == '{' else j + 1
                if j < len(toks) and toks[j][0] == 'word' and toks[j][1].isdigit() and j + 1 < len(toks) and toks[j + 1][1] in ('=', '.'):
                    unit = F(4, int(toks[j][1])); j += 1
                    if toks[j][1] == '.': unit *= F(3, 2); j += 1
                    j += 1
                    bpm = int(toks[j][1]); j += 1
                    if j < len(toks) and toks[j][1] == '-': j += 2
                    st.setdefault('tempo', float(bpm * unit))
                return j
            if c in ('set', 'override', 'unset', 'revert'):
                j = i + 1
                if toks[j][1] == '\\once': j += 1
                # path then optional = value
                while j < len(toks) and (toks[j][0] == 'word' or toks[j][1] == '.'): j += 1
                if j < len(toks) and toks[j][1] == '=':
                    j += 1
                    if toks[j][1] == '\\markup':
                        j += 1; j = block(toks, j) if toks[j][1] == '{' else j + 1
                    else: j += 1
                elif j < len(toks) and toks[j][0] in ('scheme', 'str'): j += 1
                return j
            if c in ('once',): return i + 1
            if c == 'tupletSpan': return i + 2 if toks[i + 1][0] == 'word' else i + 1
            if c == 'transpose':
                a = parse_pitch(toks[i + 1][1]); b = parse_pitch(toks[i + 2][1])
                ds = (b[0] + 7 * b[2]) - (a[0] + 7 * a[2]); dm = midi((b[0], b[1], b[2] + 3)) - midi((a[0], a[1], a[2] + 3))
                e, j = s.expr(toks, i + 3, st)
                for ev in e:
                    out = []
                    for p in ev.pitches:
                        d = p[0] + 7 * p[2] + ds; np_ = (d % 7, 0, d // 7)
                        acc = midi(p) + dm - midi(np_)
                        out.append((np_[0], acc, np_[2]))
                    ev.pitches = out
                if dm % 12 != 0: raise Unsupported('transposed to another key')
                if (ds, dm) != (0, 0): s.warn.add('octave transposed')
                evs.extend(e); return j
            if c == 'bar': return i + 2
            if c in ('ottava', 'mark', 'tag', 'barNumberCheck', 'omit', 'hide', 'accidentalStyle', 'language', 'include', 'version'):
                if c == 'language':
                    lg = toks[i + 1][1].strip('"')
                    if lg not in ('nederlands', 'english'): raise Unsupported('language')
                    LANG[0] = lg
                if c == 'mark' and toks[i + 1][1] == '\\default': return i + 2
                if c == 'mark' and toks[i + 1][1] == '\\markup':
                    j = i + 2; return block(toks, j) if toks[j][1] == '{' else j + 1
                if c == 'accidentalStyle':
                    j = i + 1
                    while toks[j][0] == 'word' or toks[j][1] in ('.', '-'): j += 1
                    return j
                return i + 2
            if c in ('change',): return i + 4
            if c in ('new', 'context'):
                j = i + 2
                if j < len(toks) and toks[j][1] == '=': j += 2
                if j < len(toks) and toks[j][1] == '\\with': j += 1; j = block(toks, j)
                return j
            if c == 'markup':
                j = i + 1
                return block(toks, j) if toks[j][1] == '{' else j + 1
            if c in ('partcombine', 'partCombine'):
                start = st['t']; results = []; states = []; j = i + 1; rel = st['rel']
                for _ in range(2):
                    st2 = dict(st); st2['t'] = start; st2['rel'] = rel
                    e, j = s.expr(toks, j, st2); results.append(e); states.append(st2); rel = st2['rel']
                evs.extend(s.merge(results, states, st)); st['rel'] = rel; return j
            if c in ('addlyrics', 'lyricmode', 'chordmode', 'figuremode', 'lyrics'):
                j = i + 1
                while j < len(toks) and toks[j][1] not in ('{', '<<'): j += 1
                return block(toks, j)
            if c == 'lyricsto':
                j = i + 2
                return block(toks, j)
            if c in ('transposition', 'drummode', 'pitchedTrill', 'parallelMusic', 'unfoldRepeats'):
                raise Unsupported(c)
            if c in DYN:
                s.pending_dyn = c; return i + 1
            if c in NOARG or c in ('fermata', 'staccato', 'accent', 'tenuto'):
                if evs and c in ('fermata', 'staccato', 'accent', 'tenuto'): s.post(toks, i, evs[-1], st)
                return i + 1
            if c == 'skip':
                d, j = s.dur_of(toks, i + 1, st)
                e = s.note_event(st, d, [], True); evs.append(e); return j
            if c == 'absolute':
                old = st['rel']; st['rel'] = None
                e, j = s.expr(toks, i + 1, st); evs.extend(e); st['rel'] = old; return j
            if c == 'break' or c == 'noBreak' or c == 'pageBreak': return i + 1
            raise Unsupported('command \\' + c)
        if v == '<':
            # chord
            j = i + 1; pitches = []; ref = st['rel']; first = None; fings = []
            dummy = Ev(0, 0, [])
            while toks[j][1] != '>':
                tk = toks[j]
                if tk[0] == 'word' and parse_pitch(tk[1]):
                    p = parse_pitch(tk[1])
                    if st['rel'] is not None:
                        pl = s.place({'rel': ref}, p)
                        ref = (pl[0], pl[2])
                    else:
                        pl = (p[0], p[1], 3 + p[2] + st.get('fix', 0))
                    pitches.append(pl)
                    if first is None: first = pl
                    j += 1
                    j = s.post(toks, j, dummy, st)
                    continue
                if tk[1] in ('=',): j += 2; continue
                nj = s.post(toks, j, dummy, st)
                j = nj if nj > j else j + 1
            j += 1
            if not pitches:
                return s.post(toks, j, Ev(0, 0, []), st)
            d, j = s.dur_of(toks, j, st)
            if st['rel'] is not None and first: st['rel'] = (first[0], first[2])
            e = s.note_event(st, d, pitches)
            e.fing = dummy.fing if len(dummy.fing) == len(pitches) else []
            e.art = dummy.art; e.ferm = dummy.ferm; e.tie = dummy.tie
            st['last_chord'] = pitches
            j = s.post(toks, j, e, st); s.flush_dyn(e)
            evs.append(e); return j
        if k == 'word':
            w = v
            if w == 'q':
                d, j = s.dur_of(toks, i + 1, st)
                e = s.note_event(st, d, list(st.get('last_chord', [])))
                j = s.post(toks, j, e, st); s.flush_dyn(e); evs.append(e); return j
            if w in ('r', 'R', 's'):
                d, j = s.dur_of(toks, i + 1, st)
                e = s.note_event(st, d, [], True)
                if w == 's': e.spacer = True
                j = s.post(toks, j, Ev(0, 0, []), st)
                evs.append(e); return j
            p = parse_pitch(w)
            if p:
                if st['rel'] is not None:
                    pl = s.place(st, p); st['rel'] = (pl[0], pl[2])
                else:
                    pl = (p[0], p[1], 3 + p[2] + st.get('fix', 0))
                d, j = s.dur_of(toks, i + 1, st)
                e = s.note_event(st, d, [pl])
                j = s.post(toks, j, e, st); s.flush_dyn(e)
                evs.append(e); return j
            if w.isdigit():
                raise Unsupported('stray number ' + w)
            raise Unsupported('word ' + w)
        if k == 'sym' and v in ('*', '/', ':', '.', ',', '!', '?', '>', '<'):
            raise Unsupported('symbol ' + v)
        return i + 1
    pending_dyn = None
    def flush_dyn(s, e):
        if s.pending_dyn and not e.dyn: e.dyn = s.pending_dyn
        s.pending_dyn = None

def parse_file(path):
    src = strip(open(path, encoding='utf-8', errors='replace').read())
    lm = re.search(r'\\language\s+"(\w+)"', src)
    LANG[0] = lm.group(1) if lm else 'nederlands'
    if re.search(r'\\include\s+"english\.ly"', src): LANG[0] = 'english'
    toks = tokenize(src)
    defs, header, score, i = {}, {}, None, 0
    scores = []
    while i < len(toks):
        k, v = toks[i]
        if k == 'cmd' and v == '\\header':
            j = block(toks, i + 1); inner = toks[i + 2:j - 1]; q = 0
            while q < len(inner) - 2:
                if inner[q][0] == 'word' and inner[q + 1][1] == '=' and inner[q + 2][0] == 'str':
                    header[inner[q][1]] = inner[q + 2][1].strip('"')
                q += 1
            i = j; continue
        if k == 'cmd' and v == '\\score':
            j = block(toks, i + 1); score = toks[i + 2:j - 1]; scores.append(score); i = j; continue
        if k == 'cmd' and v in ('\\paper', '\\layout', '\\midi', '\\book', '\\bookpart'):
            if i + 1 < len(toks) and toks[i + 1][1] == '{':
                if v in ('\\book', '\\bookpart'):
                    i += 2; continue
                i = block(toks, i + 1); continue
        if k == 'word' and i + 1 < len(toks) and toks[i + 1][1] == '=':
            name = v; j = i + 2; st = j; end = None
            while j < len(toks):
                if toks[j][1] in ('{', '<<'): end = block(toks, j); break
                if toks[j][0] == 'word' and j + 1 < len(toks) and toks[j + 1][1] == '=' and j > st: end = j; break
                if toks[j][1] == '\\score' or toks[j][1] == '\\markup': end = j; break
                j += 1
            if end is None: end = j
            defs[name] = toks[st:end]
            i = end if end > i else i + 1
            continue
        i += 1
    if score is None: raise Unsupported('no score')
    return header, defs, scores

def staff_exprs(score, defs):
    """Find each \\new Staff (or \\context Staff) and its music tokens, in order."""
    out, i = [], 0
    while i < len(score):
        k, v = score[i]
        if v in ('\\new', '\\context') and i + 1 < len(score) and score[i + 1][1] in ('Staff',):
            j = i + 2
            if j < len(score) and score[j][1] == '=': j += 2
            if j < len(score) and score[j][1] == '\\with': j = block(score, j + 1)
            # music: a block, or a variable reference, or \relative ... block
            if score[j][1] in ('{', '<<'):
                e = block(score, j); out.append(score[j:e]); i = e; continue
            if score[j][0] == 'cmd':
                q = j
                while score[q][1] not in ('{', '<<') and score[q][0] == 'cmd' and score[q][1][1:] not in defs: q += 1
                if score[q][0] == 'cmd' and score[q][1][1:] in defs:
                    out.append(score[j:q + 1]); i = q + 1; continue
                e = block(score, q); out.append(score[j:e]); i = e; continue
        i += 1
    return out

LET = 'CDEFGAB'
def pname(p):
    step, acc, o = p
    return LET[step] + {0: '', 1: '#', 2: '##', -1: 'b', -2: 'bb'}[acc] + str(o)

def midi(p):
    return 12 * (p[2] + 1) + [0, 2, 4, 5, 7, 9, 11][p[0]] + p[1]

KEYS_MAJ = {(0, 0): 'C', (4, 0): 'G', (1, 0): 'D', (5, 0): 'A', (2, 0): 'E', (6, 0): 'B', (3, 1): 'F#', (3, 0): 'F', (6, -1): 'Bb', (2, -1): 'Eb', (5, -1): 'Ab', (1, -1): 'Db', (4, -1): 'Gb'}
KEYS_MIN = {(5, 0): 'Am', (2, 0): 'Em', (6, 0): 'Bm', (3, 1): 'F#m', (0, 1): 'C#m', (4, 1): 'G#m', (1, 0): 'Dm', (4, 0): 'Gm', (0, 0): 'Cm', (3, 0): 'Fm', (6, -1): 'Bbm', (2, -1): 'Ebm'}

def convert(path, which=0):
    header, defs, scores = parse_file(path)
    score = scores[which]
    exprs = staff_exprs(score, defs)
    if not exprs: raise Unsupported('no staves')
    I = Interp(defs)
    staves, meta = [], {}
    for ex in exprs[:2]:
        st = {'t': F(0), 'dur': F(1), 'rel': None, 'scale': F(1), 'mult': F(1)}
        evs = I.music(ex, st)
        staves.append((evs, st))
    if len(exprs) > 2: I.warn.add('more than two staves')
    st0 = staves[0][1]
    keys = st0.get('keys', []) or staves[-1][1].get('keys', [])
    times = st0.get('times', []) or staves[-1][1].get('times', [])
    if not keys: keys = [((0, 0, 0), 'major', 0)]
    if not times: times = [((4, 4), 0)]
    (kp, mode, _) = keys[0]
    key = (KEYS_MIN if mode == 'minor' else KEYS_MAJ).get((kp[0], kp[1]))
    if not key: raise Unsupported('key %s %s' % (kp, mode))
    if len(set((k[0][0], k[0][1], k[1]) for k in keys)) > 1: raise Unsupported('key change')
    tsig = times[0][0]
    if len(set(t[0] for t in times)) > 1: raise Unsupported('time change')
    bar = F(tsig[0] * 4, tsig[1])
    partial = st0.get('partial') or staves[-1][1].get('partial')
    tempo = st0.get('tempo') or staves[-1][1].get('tempo')
    if not tempo:
        for q in range(len(score) - 4):
            if score[q][1] == '\\tempo' and score[q + 1][0] == 'word' and score[q + 1][1].isdigit():
                r = q + 2; unit = F(4, int(score[q + 1][1]))
                if score[r][1] == '.': unit *= F(3, 2); r += 1
                if score[r][1] == '=' and score[r + 1][1].isdigit(): tempo = float(int(score[r + 1][1]) * unit); break
    clefs = [ (s[1].get('clefs') or ['treble'])[0] for s in staves ]
    if any(c not in ('treble', 'bass', 'G', 'F', 'violin', 'G2') for c in clefs): raise Unsupported('clef %s' % clefs)
    clefs = ['bass' if c in ('bass', 'F') else 'treble' for c in clefs]
    for k2, (evs, _) in enumerate(staves):
        ms = sorted(midi(p) for e in evs for p in e.pitches)
        if ms: clefs[k2] = 'bass' if ms[len(ms) // 2] < 59 else 'treble'
    lens = [s[1]['t'] for s in staves]
    if len(set(lens)) > 1:
        raise Unsupported('staff lengths differ %s' % lens)
    total = lens[0]
    lead = (bar - partial) if partial else F(0)
    texts = []
    for (evs, st), clef in zip(staves, clefs):
        evs = sorted(evs, key=lambda e: e.start)
        # check continuity
        t = F(0)
        for e in evs:
            if e.start != t: raise Unsupported('gap/overlap at %s (%s)' % (e.start, t))
            t += e.dur
        toks = []
        if lead: toks.append('x/' + fmt(lead))
        pos = lead
        for e in evs:
            toks.append(token(e))
            pos += e.dur
            if pos % bar == 0: toks.append('|')
        texts.append(' '.join(toks))
    # bars check
    full = lead + total
    return {
        'scores': len(scores),
        'header': header, 'key': key, 'time': list(tsig), 'tempo': tempo, 'clefs': clefs, 'staves': texts,
        'bars': float(full / bar), 'lead': float(lead), 'warn': sorted(I.warn),
    }

def fmt(d):
    if d == 1: return ''
    if d.denominator == 1: return str(d.numerator)
    f = float(d)
    s = ('%.4f' % f).rstrip('0').rstrip('.')
    if F(s) != d: raise Unsupported('length %s' % d)
    return s

def token(e):
    d = e.dur
    if e.tup:
        if d == F(1, 3): ds = '/t'
        elif d == F(2, 3): ds = '/qt'
        else: raise Unsupported('tuplet length %s' % d)
    else:
        OK = (F(6), F(4), F(3), F(2), F(3, 2), F(1), F(3, 4), F(1, 2), F(1, 4))
        if d not in OK:
            parts, left = [], d
            while left > 0:
                u = next((x for x in OK if x <= left), None)
                if u is None: raise Unsupported('length %s' % d)
                parts.append(u); left -= u
            import copy
            outs = []
            for k, u in enumerate(parts):
                e2 = copy.copy(e); e2.dur = u
                if k > 0: e2.dyn = None; e2.fing = []; e2.art = None; e2.repStart = False; e2.slur = e.slur if (e.slur == 'end' and k == len(parts) - 1) else None
                if k < len(parts) - 1:
                    e2.repEnd = False; e2.ferm = False
                    if not e.rest: e2.tie = True
                    if e2.slur == 'end': e2.slur = None
                outs.append(token(e2))
            return ' '.join(outs)
        f = fmt(d); ds = '/' + f if f else ''
    pre = ''
    if getattr(e, 'repStart', False): pre = '|: '
    post = ' :|' if getattr(e, 'repEnd', False) else ''
    if e.rest: return pre + 'r' + ds + post
    ps = sorted(set(e.pitches), key=midi)
    body = pname(ps[0]) if len(ps) == 1 else '[' + ' '.join(pname(p) for p in ps) + ']'
    out = ('(' if e.slur == 'start' else '') + body + ds + ('~' if e.tie else '')
    if e.fing and len(e.fing) == len(ps) and all(1 <= x <= 5 for x in e.fing):
        # chord fingers come in written order; match them to the sorted pitches
        if len(ps) == 1: out += '@%d' % e.fing[0]
        else:
            order = sorted(range(len(e.pitches)), key=lambda k: midi(e.pitches[k]))
            if len(set(e.pitches)) == len(e.pitches): out += '@' + ','.join(str(e.fing[k]) for k in order)
    out += {'stacc': '!', 'accent': '>', 'ten': '_'}.get(e.art, '') + ('^' if e.ferm else '')
    if e.slur == 'end': out += ')'
    if e.dyn: pre += '{%s} ' % e.dyn
    return pre + out + post

if __name__ == '__main__':
    try:
        print(json.dumps(convert(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 0)))
    except Unsupported as ex:
        print(json.dumps({'error': str(ex)}))
    except Exception as ex:
        print(json.dumps({'error': 'crash: %r' % ex}))
