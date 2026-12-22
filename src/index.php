<?php
// This file must still PARSE on PHP 7.4, so that an old server shows the message below and not a blank page.
// The same goes for everything in lib/ (no match, ?->, enums, union types, named arguments, catch without a variable).
if (PHP_VERSION_ID < 80100) {
    header('Content-Type: text/plain; charset=utf-8', true, 500);
    echo 'Client Screen Recorder needs PHP 8.1 or newer. This server runs PHP ' . PHP_VERSION . ".\n"
        . "You can usually change the PHP version in your hosting control panel.\n";
    exit;
}
define('CSR_VERSION', 'dev');
define('CSR_DIR', __DIR__);

require __DIR__ . '/lib/bundle.php';
require __DIR__ . '/lib/http.php';
require __DIR__ . '/lib/config.php';
require __DIR__ . '/lib/i18n.php';
require __DIR__ . '/lib/storage.php';
require __DIR__ . '/lib/auth.php';
require __DIR__ . '/lib/upload.php';
require __DIR__ . '/lib/video.php';
require __DIR__ . '/lib/face.php';
require __DIR__ . '/lib/views.php';
require __DIR__ . '/lib/admin.php';
require __DIR__ . '/lib/router.php';

run();
