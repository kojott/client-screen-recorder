<?php

/** Sends a video, or just the requested part of it; without parts there is no seeking and Safari plays nothing. */
function send_video(string $file): never {
    $type = pathinfo($file, PATHINFO_EXTENSION);
    header("Content-Type: video/$type");
    header("Content-Disposition: inline; filename=\"recording.$type\"");
    header('Cache-Control: private, no-cache');

    // Our nginx (Docker) sends the file itself, so a slow viewer does not occupy PHP.
    $accel = (string) getenv('CSR_ACCEL');
    if ($accel !== '') {
        header('X-Accel-Redirect: ' . $accel . substr($file, strlen(config()['data_dir']) + 1));
        exit;
    }

    $size = filesize($file);
    $etag = '"' . md5(basename($file) . $size . filemtime($file)) . '"';
    header('Accept-Ranges: bytes');
    header("ETag: $etag");
    if (($_SERVER['HTTP_IF_NONE_MATCH'] ?? '') === $etag) { http_response_code(304); exit; }

    $from = 0;
    $to = $size - 1;
    $range = $_SERVER['HTTP_RANGE'] ?? '';
    if (isset($_SERVER['HTTP_IF_RANGE']) && $_SERVER['HTTP_IF_RANGE'] !== $etag) $range = '';
    // Several ranges at once or nonsense may be ignored; the whole file is sent then.
    if (preg_match('/^bytes=(\d{0,15})-(\d{0,15})$/D', $range, $m) && $m[1] . $m[2] !== ''
        && ($m[1] === '' || $m[2] === '' || (int) $m[1] <= (int) $m[2])) {
        if ($m[1] === '') {
            $from = max(0, $size - (int) $m[2]);
        } else {
            $from = (int) $m[1];
            if ($m[2] !== '') $to = min($to, (int) $m[2]);
        }
        if ($from >= $size || $from > $to) {
            http_response_code(416);
            header("Content-Range: bytes */$size");
            exit;
        }
        http_response_code(206);
        header("Content-Range: bytes $from-$to/$size");
    }
    header('Content-Length: ' . ($to - $from + 1));
    if ($_SERVER['REQUEST_METHOD'] === 'HEAD') exit;

    if (function_exists('set_time_limit')) @set_time_limit(0);
    while (ob_get_level()) ob_end_clean();
    $f = fopen($file, 'rb');
    fseek($f, $from);
    for ($left = $to - $from + 1; $left > 0 && !connection_aborted(); $left -= strlen($data)) {
        $data = fread($f, min(262144, $left));
        if ($data === false || $data === '') break;
        echo $data;
        flush();
    }
    exit;
}
