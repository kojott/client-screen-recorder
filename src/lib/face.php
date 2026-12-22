<?php
// Automatic face centring is optional: it works when the folder csr-face is next to the recorder.
// The files go through PHP because many hosts send .mjs and .wasm with a type the browser refuses.

const FACE_FILES = [
    'vision_bundle.mjs' => 'text/javascript',
    'vision_wasm_internal.js' => 'text/javascript',
    'vision_wasm_internal.wasm' => 'application/wasm',
    'face.tflite' => 'application/octet-stream',
];

function face_dir(): ?string {
    foreach ([CSR_DIR . '/csr-face', CSR_DIR . '/face'] as $dir) {
        $complete = true;
        foreach (FACE_FILES as $name => $type) $complete = $complete && is_file("$dir/$name");
        if ($complete) return $dir;
    }
    return null;
}

function send_face(string $name): never {
    $dir = face_dir();
    if (!$dir || !isset(FACE_FILES[$name])) { http_response_code(404); exit; }
    header('Content-Type: ' . FACE_FILES[$name]);
    header('Content-Length: ' . filesize("$dir/$name"));
    header('Cache-Control: public, max-age=2592000');
    while (ob_get_level()) ob_end_clean();
    readfile("$dir/$name");
    exit;
}
