#!/bin/sh
# Looks for private words in the files, their names, the pictures' metadata, the whole history and the author names.
#   sh tools/privacy-check.sh LIST       LIST: a file outside git, one extended regular expression per line
# The history means branches and tags, which is what a push publishes. Google's own vision_* files are left out.
# In media only readable strings of 8 and more characters count; shorter ones occur in compressed data by chance.
set -u
export LC_ALL=C
list=$(cd "$(dirname "$1")" && pwd)/$(basename "$1"); cd "$(dirname "$0")/.."; bad=0
media='\.(png|webp|mp4|woff2|tflite)$'; files=$(mktemp)
hit() { echo "FOUND in $1:"; echo "$2" | cut -c1-200 | head -20; bad=1; }
git ls-files -co --exclude-standard > "$files"
out=$(grep -vE "$media|^src/face/vision_" "$files" | tr '\n' '\0' | xargs -0 grep -aiEnf "$list"); [ -z "$out" ] || hit files "$out"
out=$(grep -iEf "$list" "$files"); [ -z "$out" ] || hit 'file names' "$out"
[ ! -f dist/recorder.php ] || { out=$(grep -aiEnf "$list" dist/recorder.php); [ -z "$out" ] || hit dist "$out"; }
for f in $(grep -E "$media" "$files"); do out=$(strings -n 8 "$f" | grep -iEf "$list"); [ -z "$out" ] || hit "$f" "$out"; done
if git rev-parse -q --verify HEAD >/dev/null; then
  out=$(git log --branches --tags -p --format='%an <%ae>%n%cn <%ce>%n%B' -- . ':!src/face/vision_*' | grep -aiEf "$list"); [ -z "$out" ] || hit history "$out"
  git rev-list --objects --branches --tags | grep -E "$media" | while read -r id name; do
    git cat-file blob "$id" | strings -n 8 | grep -iEf "$list" | sed "s|^|$name in history: |"; done > "$files"
  [ ! -s "$files" ] || hit 'media in history' "$(cat "$files")"
  git log --branches --tags --format='%an <%ae> | %cn <%ce>' | sort | uniq -c
fi
rm -f "$files"
[ $bad = 0 ] && echo 'Nothing private found.'; exit $bad
