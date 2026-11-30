#!/bin/sh
# Rebuild src/content/library-pd.ts from the Mutopia Project LilyPond sources.
#   git clone --depth 1 --filter=blob:none --sparse https://github.com/MutopiaProject/MutopiaProject mutopia
#   (cd mutopia && git sparse-checkout set ftp/BachJS ftp/BurgmullerJFF ftp/ClementiM ftp/CzernyC ftp/HandelGF ftp/MozartWA ftp/TchaikovskyPI ftp/Traditional ftp/Anonymous)
#   scripts/library/convert.sh mutopia
# Only files whose header says "Public Domain" are converted. Every result is then checked by tests/library.test.ts.
set -e
SRC=$(cd "$1" && pwd); HERE=$(cd "$(dirname "$0")" && pwd); OUT=$(mktemp -d)
cd "$SRC"
for d in $(find ftp -name "*.ly" -exec dirname {} \; | sort -u); do
  grep -h -i -E "^\s*(license|copyright)\s*=" "$d"/*.ly | head -1 | grep -q "Public Domain" || continue
  for f in "$d"/*.ly; do
    n=$(echo "$f" | sed 's|ftp/||; s|/[^/]*\.ly$||; s|/|__|g')
    for k in 0 1 2; do
      python3 "$HERE/ly2txt.py" "$f" $k > "$OUT/$n@$k.json" 2>/dev/null || true
      if grep -q "list index out of range" "$OUT/$n@$k.json"; then rm "$OUT/$n@$k.json"; break; fi
    done
  done
done
python3 "$HERE/gen.py" "$OUT" "$HERE/../../src/content/library-pd.ts"
