<?php
// Development version: reads the files from disk. tools/build.php replaces this file with their contents.

/** Text of an asset or language file; fonts come as base64. */
function bundle(string $name): string {
    $data = (string) file_get_contents(CSR_DIR . '/' . $name);
    return substr($name, -6) === '.woff2' ? base64_encode($data) : $data;
}

/** Codes of the available languages. */
function languages(): array {
    return array_map(function ($file) { return basename($file, '.json'); }, glob(CSR_DIR . '/lang/*.json'));
}
