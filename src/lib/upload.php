<?php
// The recorder sends a video in parts: info, then chunk (offset 0, 900 kB, ...), then finish.
// Every step can be repeated safely after a lost connection.

const MAX_CHUNK = 1048576;
const MIN_SPACE = 10485760;      // with less than this left, about half a minute, a recording is not worth starting

/** File extension by the real content, not by what the browser claims. */
function video_type(string $head): ?string {
    if (strncmp($head, "\x1A\x45\xDF\xA3", 4) === 0) return 'webm';
    return substr($head, 4, 4) === 'ftyp' ? 'mp4' : null;
}

function finished_video(string $dir, string $id): ?string {
    return files_in($dir, "/_$id\.(webm|mp4)$/D")[0] ?? null;
}

function handle_upload(string $action): never {
    $link = find_link(query('k'));
    if (!$link) json_out(403, ['error' => 'unknown link']);
    $dir = data_root() . '/r/' . $link['id'];
    if (!make_dir($dir)) json_out(500, ['error' => 'cannot create folder']);

    if ($action === 'info') {
        sweep($dir);
        // Storage problems must show before recording, not after it.
        if (!is_writable($dir)) json_out(500, ['error' => 'cannot write']);
        $max = config()['max_file'];
        $space = space_left($dir);
        if ($space < min($max, MIN_SPACE)) json_out(507, ['error' => 'full']);
        json_out(200, ['max_bytes' => (int) min($space, $max)]);
    }
    if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') json_out(405, ['error' => 'POST only']);
    $id = query('id');
    if (!preg_match('/^[a-f0-9]{32}$/D', $id)) json_out(400, ['error' => 'bad id']);
    if ($action === 'chunk') save_chunk($dir, $id);
    if ($action === 'finish') finish_upload($dir, $id, $link);
    json_out(400, ['error' => 'unknown action']);
}

function save_chunk(string $dir, string $id): never {
    $part = "$dir/$id.part";
    $offset = filter_var(query('offset'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 0]]);
    if ($offset === false) json_out(400, ['error' => 'bad offset']);
    $data = (string) file_get_contents('php://input', false, null, 0, MAX_CHUNK + 1);
    $length = strlen($data);
    if ($length === 0 || $length > MAX_CHUNK) json_out(413, ['error' => 'bad part size']);
    if ($offset + $length > config()['max_file']) json_out(413, ['error' => 'recording too large']);
    if (finished_video($dir, $id)) json_out(200, ['ok' => true]);      // already stored, only finish has to be repeated

    if ($offset === 0 && !video_type($data)) json_out(415, ['error' => 'not a webm or mp4 video']);
    if ($offset > 0 && !is_file($part)) json_out(409, ['error' => 'previous part missing']);
    if ($offset + $length > space_left($dir, $part)) json_out(413, ['error' => 'full']);

    $file = @fopen($part, 'c+b');
    if (!$file || !flock($file, LOCK_EX)) json_out(500, ['error' => 'cannot write']);
    // Written at a fixed position: a part sent twice doubles nothing.
    if (fstat($file)['size'] < $offset) json_out(409, ['error' => 'previous part missing']);
    fseek($file, $offset);
    if (@fwrite($file, $data) !== $length || !fflush($file)) json_out(500, ['error' => 'cannot write']);
    fclose($file);
    json_out(200, ['ok' => true]);
}

function finish_upload(string $dir, string $id, array $link): never {
    $root = data_root();
    $part = "$dir/$id.part";
    $lock = lock_file("$dir/.lock");                                   // simultaneous finishes go one by one
    $video = finished_video($dir, $id);
    if ($video) {
        $play = recording_info($video)['play'] ?? null;
        if ($play) json_out(200, ['ok' => true, 'play' => $play]);     // finish sent again
    }
    $meta = json_decode((string) file_get_contents('php://input', false, null, 0, 65536), true);
    if (!is_array($meta)) json_out(400, ['error' => 'recording missing']);

    if (!$video) {                                                     // else the last attempt stopped before the description
        if (!is_file($part)) json_out(400, ['error' => 'recording missing']);
        if (filesize($part) !== ($meta['size'] ?? null)) json_out(409, ['error' => 'size does not match']);
        $type = video_type((string) file_get_contents($part, false, null, 0, 12));
        if (!$type) json_out(415, ['error' => 'not a webm or mp4 video']);
        $video = "$dir/" . gmdate('Y-m-d_H-i-s') . "_$id.$type";
        if (!@rename($part, $video)) json_out(500, ['error' => 'cannot store']);
    }
    $play = bin2hex(random_bytes(16));
    $note = cut(is_string($meta['note'] ?? null) ? trim($meta['note']) : '', 5000);
    $info = json_encode([
        'title' => $link['title'],
        'web' => $link['web'],
        'sent' => gmdate('c'),
        'note' => $note,
        'size' => filesize($video),
        'browser' => cut($_SERVER['HTTP_USER_AGENT'] ?? '', 300),
        'play' => $play,
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT | JSON_INVALID_UTF8_SUBSTITUTE);
    if (!write_whole("$root/v/$play", substr($video, strlen($root) + 1))) json_out(500, ['error' => 'cannot store']);
    if (!write_whole(preg_replace('/\.\w+$/', '.json', $video), $info)) {
        @unlink("$root/v/$play");
        json_out(500, ['error' => 'cannot store']);
    }
    fclose($lock);

    $email = (string) config()['email'];
    if ($email !== '' && function_exists('mail')) {
        $lang = in_array(config()['lang'], languages(), true) ? config()['lang'] : 'en';     // the owner's, not the client's
        $subject = '=?UTF-8?B?' . base64_encode(t('mail.subject', ['title' => $link['title']], $lang)) . '?=';
        @mail($email, $subject, t('mail.body', [], $lang) . ($note !== '' ? "\n\n" . $note : ''), "Content-Type: text/plain; charset=utf-8");
    }
    json_out(200, ['ok' => true, 'play' => $play]);
}
