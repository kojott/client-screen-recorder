<?php
// <data_dir>/                      may sit in the public folder of a server that ignores .htaccess, therefore:
//   .htaccess, index.*             stop Apache; elsewhere they at least hide the list of files
//   <32 random hex characters>/    everything real is in here, and only PHP knows the name
//     secret, session              sign the owner's sign-in; a new session signs everyone out
//     links.json                   code => {id, title, web, created}
//     v/<play code>                contains the path of the recording
//     r/<link id>/<UTC time>_<id>.webm|mp4 + .json, or <id>.part while it is being sent

class StorageError extends Exception {}

const MAX_RECORDINGS = 500;      // of one link, so that nobody can fill the disk and the owner's list with tiny files

/** Paths of the files in a folder whose names match. Not glob(), which stumbles over [ ] in the path. */
function files_in(string $dir, string $pattern): array {
    return array_map(function ($name) use ($dir) { return "$dir/$name"; }, array_values(preg_grep($pattern, @scandir($dir) ?: [])));
}

function make_dir(string $dir): bool {
    return is_dir($dir) || @mkdir($dir, 0750, true) || is_dir($dir);
}

/** Writes next to the target and renames, so that a full disk never leaves half a file. */
function write_whole(string $file, string $data): bool {
    $tmp = dirname($file) . '/' . bin2hex(random_bytes(8)) . '.part';
    if (@file_put_contents($tmp, $data) === strlen($data) && @rename($tmp, $file)) return true;
    @unlink($tmp);
    return false;
}

/** Opens and locks a file. The lock ends with fclose() or with the request. */
function lock_file(string $file) {
    $lock = @fopen($file, 'c');
    if (!$lock || !flock($lock, LOCK_EX)) throw new StorageError('lock');
    return $lock;
}

/** The secret folder with everything in it. Created on first use. */
function data_root(): string {
    static $root = null;
    if ($root !== null) return $root;
    $dir = config()['data_dir'];
    $find = function () use ($dir) {
        if (@scandir($dir) === false) throw new StorageError('list');
        $all = array_filter(files_in($dir, '/^[0-9a-f]{32}$/D'), function ($path) {
            return is_file("$path/secret") || !is_readable($path);      // unreadable: unpacked by another user, do not start a new one
        });
        // For example a backup unpacked next to a new start. Guessing would hide one half of the recordings.
        if (count($all) > 1) throw new StorageError('there are two folders with random names, keep one');
        return $all ? reset($all) : null;
    };
    if (!make_dir($dir)) throw new StorageError('create');
    $guards = [
        '.htaccess' => "<IfModule mod_authz_core.c>\nRequire all denied\n</IfModule>\n<IfModule !mod_authz_core.c>\nDeny from all\n</IfModule>\n",
        'index.html' => '', 'index.htm' => '', 'index.php' => '',
    ];
    foreach ($guards as $name => $text) if (!is_file("$dir/$name")) @file_put_contents("$dir/$name", $text);

    $found = $find();
    if ($found === null) {
        $lock = lock_file("$dir/.lock");
        $found = $find();                       // someone else may have been faster
        if ($found === null) {
            $new = $dir . '/' . bin2hex(random_bytes(16));
            if (!make_dir("$new/v") || !make_dir("$new/r")
                || @file_put_contents("$new/index.html", '') !== 0 || @file_put_contents("$new/index.php", '') !== 0
                || !write_whole("$new/secret", bin2hex(random_bytes(32)))) throw new StorageError('create');
            $found = $new;
        }
        fclose($lock);
    }
    return $root = $found;
}

function secret(): string {
    $secret = (string) @file_get_contents(data_root() . '/secret');
    if (!preg_match('/^[0-9a-f]{64}$/D', $secret)) throw new StorageError('secret');
    return $secret;
}

/** Links by code, oldest first. */
function links(): array {
    $file = data_root() . '/links.json';
    if (!is_file($file)) return [];
    $links = json_decode((string) @file_get_contents($file), true);
    if (!is_array($links)) throw new StorageError('links');     // never go on and overwrite a list that could not be read
    return $links;
}

/** Changes the list of links under a lock. */
function change_links(callable $change): void {
    $lock = lock_file(data_root() . '/links.lock');
    $links = $change(links());
    if (!write_whole(data_root() . '/links.json', json_encode((object) $links, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES))) {
        throw new StorageError('links');
    }
    fclose($lock);
}

function find_link(string $code): ?array {
    return preg_match('/^[0-9a-f]{32}$/D', $code) ? (links()[$code] ?? null) : null;
}

/** File of a recording by its play code. Only a code and a path of the expected shape ever reach the disk. */
function find_recording(string $code): ?string {
    if (!preg_match('/^[0-9a-f]{32}$/D', $code)) return null;
    $root = data_root();
    $path = @file_get_contents("$root/v/$code");
    if (!is_string($path) || !preg_match('~^r/[0-9a-f]{16}/\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d_[0-9a-f]{32}\.(webm|mp4)$~D', $path)) return null;
    return is_file("$root/$path") ? "$root/$path" : null;
}

/** What is stored next to a recording. */
function recording_info(string $file): array {
    $info = json_decode((string) @file_get_contents(preg_replace('/\.\w+$/', '.json', $file)), true);
    return is_array($info) ? $info : [];
}

/** All recordings, newest first. */
function recordings(): array {
    $list = [];
    foreach (files_in(data_root() . '/r', '/^[0-9a-f]{16}$/D') as $dir) {
        foreach (files_in($dir, '/\.(webm|mp4)$/D') as $file) {
            $info = recording_info($file);          // empty when the server died before writing it; the video is still there
            $list[basename($file)] = [
                'file' => basename($file), 'link' => basename($dir), 'bytes' => (int) filesize($file),
                'title' => (string) ($info['title'] ?? ''), 'note' => cut((string) ($info['note'] ?? ''), 200),
                'browser' => (string) ($info['browser'] ?? ''), 'play' => (string) ($info['play'] ?? ''),
            ];
        }
    }
    krsort($list);
    return array_values($list);
}

/** Deletes a recording for good. The name is only compared with the names found on the disk, never used as a path. */
function delete_recording(string $name): void {
    foreach (recordings() as $r) {
        if ($r['file'] !== $name) continue;
        $root = data_root();
        $video = "$root/r/$r[link]/$r[file]";
        if (!@unlink($video) && is_file($video)) throw new StorageError('delete');
        @unlink(preg_replace('/\.\w+$/', '.json', $video));
        if (preg_match('/^[0-9a-f]{32}$/D', $r['play'])) @unlink("$root/v/$r[play]");
    }
}

/** Removes uploads of one link nobody has continued for a day. */
function sweep(string $dir): void {
    foreach (files_in($dir, '/\.part$/D') as $old) if (@filemtime($old) < time() - 86400) @unlink($old);
}

/** How many bytes still fit into a folder, including what the unfinished upload $part already takes. */
function space_left(string $dir, string $part = ''): int {
    $limit = config()['max_link'];
    $count = 0;
    foreach (files_in($dir, '/^[^.]/') as $file) {
        if ($file === $part) continue;
        $limit -= (int) @filesize($file);
        if (substr($file, -5) !== '.json') $count++;
    }
    if ($count >= MAX_RECORDINGS) return 0;
    // 2 GB (5 % on a small disk) always stay free, so that recordings cannot stop other things on the server.
    $free = function_exists('disk_free_space') ? @disk_free_space($dir) : false;
    $total = function_exists('disk_total_space') ? @disk_total_space($dir) : false;
    if ($free === false || $total === false) return (int) $limit;
    clearstatcache();
    $own = $part !== '' && is_file($part) ? (int) filesize($part) : 0;
    return (int) min($limit, $free + $own - min(2 * 1024 ** 3, 0.05 * $total));
}
