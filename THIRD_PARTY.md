# Third-party software

The recorder's own code is under the MIT licence (`LICENSE`). It ships with:

| What | Where | Licence |
|---|---|---|
| MediaPipe Tasks Vision 0.10.14 and the BlazeFace model, The MediaPipe Authors (Google LLC) | `src/face`, `csr-face.zip`, Docker image. Not in `recorder.php`. | Apache 2.0, `licenses/MediaPipe-Apache-2.0.txt`. Notices and the one change: `src/face/NOTICE` |
| Familjen Grotesk font, The Familjen Grotesk Project Authors (reduced to Latin characters) | `src/assets/font.woff2`, embedded in `recorder.php` | SIL OFL 1.1, `licenses/Familjen-Grotesk-OFL.txt` |

The Docker image also contains Alpine Linux, nginx and PHP under their own licences.
