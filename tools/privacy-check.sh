#!/bin/sh
# Looks for private words in the files, the pictures' metadata, the whole history and the author names.
#   sh tools/privacy-check.sh LIST       LIST: a file outside git, one extended regular expression per line
set -u
list=$(cd "$(dirname "$1")" && pwd)/$(basename "$1"); cd "$(dirname "$0")/.."; bad=0
hit() { echo "FOUND in $1:"; echo "$2" | cut -c1-200 | head -20; bad=1; }
git ls-files -co --exclude-standard > /tmp/csr-files.$$
out=$(tr '\n' '\0' < /tmp/csr-files.$$ | xargs -0 grep -aiEnf "$list" 2>/dev/null | grep -v '^src/face/vision_'); [ -z "$out" ] || hit files "$out"
out=$(grep -iEf "$list" /tmp/csr-files.$$); [ -z "$out" ] || hit 'file names' "$out"
[ ! -d dist ] || { out=$(grep -aiEnf "$list" dist/recorder.php); [ -z "$out" ] || hit dist "$out"; }
for f in $(grep -E '\.(png|webp|mp4|woff2)$' /tmp/csr-files.$$); do
  out=$( (strings "$f"; ffprobe -v error -show_entries format_tags:stream_tags "$f" 2>/dev/null) | grep -iEf "$list"); [ -z "$out" ] || hit "$f" "$out"
done
if git rev-parse -q --verify HEAD >/dev/null; then
  out=$(git log --all -p --text --format='%H%n%an <%ae>%n%cn <%ce>%n%B' | grep -aiEf "$list"); [ -z "$out" ] || hit history "$out"
  git log --all --format='%an <%ae> | %cn <%ce>' | sort | uniq -c
fi
rm -f /tmp/csr-files.$$
[ $bad = 0 ] && echo 'Nothing private found.'; exit $bad
