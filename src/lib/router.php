<?php

function run(): void {
    quiet_errors();
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
    header('X-Robots-Tag: noindex, nofollow');
    $action = query('a');
    try {
        if (isset($_GET['health'])) {
            $ok = config()['password'] !== '' && is_writable(data_root());
            http_response_code($ok ? 200 : 503);
            header('Content-Type: text/plain');
            echo $ok ? 'ok' : 'not ready';
            return;
        }
        if (config()['password'] === '') {         // nothing is written to the disk until the owner sets a password
            if ($action !== '') json_out(503, ['error' => 'not set up']);
            handle_setup();
            return;
        }
        data_root();                               // a storage problem shows on every page, before anyone types a password
        if ($action !== '') handle_upload($action);
        if (isset($_GET['face'])) send_face(query('face'));
        if (isset($_GET['v'])) {
            $file = find_recording(query('v'));
            if ($file && isset($_GET['file'])) send_video($file);
            view_player($file, query('v'));
            return;
        }
        if (isset($_GET['admin'])) { handle_admin(); return; }
        $link = find_link(query('k'));
        if ($link) view_recorder($link); else view_bad_link();
    } catch (StorageError $e) {
        error_log('client-screen-recorder: the data folder does not work (' . $e->getMessage() . ')');
        if ($action !== '') json_out(500, ['error' => 'storage']);
        if (isset($_GET['health'])) { http_response_code(503); return; }
        view_storage_problem();
    }
}
