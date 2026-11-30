#!/bin/sh
# Render a Mutopia LilyPond file to MIDI for mid2txt.py:  ly2midi.sh <file.ly> <name>  ->  $OUT/<name>.midi (OUT defaults to /tmp/lyout)
# Works on a copy of the file's folder, with staccato marks removed so note lengths come out as written.
# Needs LilyPond (for example: python3 -m venv v && v/bin/pip install lilypond mido; LILYPOND=$(v/bin/python -c 'import lilypond; print(lilypond.executable())')).
set -e
LY=${LILYPOND:-lilypond}; OUT=${OUT:-/tmp/lyout}; mkdir -p "$OUT"
src=$(cd "$(dirname "$1")" && pwd); f=$(basename "$1"); d=$(mktemp -d)/$2; cp -r "$src" "$d"; cd "$d"
for x in *.ly *.ily; do [ -f "$x" ] || continue; sed -i -E 's/-\.|-!|\\staccato\b|\\staccatissimo\b|\\portato\b|_\.|\^\./ /g' "$x"; done
"$LY" -dno-print-pages -o "$OUT/$2" "$f" > "$OUT/$2.log" 2>&1 || true
ls "$OUT/$2.midi"
