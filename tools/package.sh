#!/bin/sh
# Everything for a release: recorder.php, csr-face.zip and their checksums in dist/.
set -e
cd "$(dirname "$0")/.."
php tools/build.php
rm -rf dist/csr-face dist/csr-face.zip
mkdir dist/csr-face
cp src/face/LICENSE src/face/NOTICE src/face/face.tflite src/face/vision_* dist/csr-face/
touch -t 202601010000 dist/csr-face dist/csr-face/*
(cd dist && zip -qX csr-face.zip csr-face csr-face/* && rm -r csr-face)
if command -v sha256sum >/dev/null; then sum=sha256sum; else sum='shasum -a 256'; fi
(cd dist && $sum recorder.php csr-face.zip > SHA256SUMS && cat SHA256SUMS)
