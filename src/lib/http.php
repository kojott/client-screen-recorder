<?php

/** String from the query, or '' for anything missing or not a string. */
function query(string $name): string {
    $value = $_GET[$name] ?? '';
    return is_string($value) ? $value : '';
}

function posted(string $name): string {
    $value = $_POST[$name] ?? '';
    return is_string($value) ? trim($value) : '';
}

function esc(string $text): string {
    return htmlspecialchars($text, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

/** First $max characters. Works without mbstring, which some hosts leave out. */
function cut(string $text, int $max): string {
    $text = htmlspecialchars_decode(htmlspecialchars($text, ENT_NOQUOTES | ENT_SUBSTITUTE, 'UTF-8'), ENT_NOQUOTES);
    return preg_match('/^.{0,' . $max . '}/su', $text, $m) ? $m[0] : '';
}

function is_https(): bool {
    $https = $_SERVER['HTTPS'] ?? '';
    // The header can be forged, but whoever forges it only fools their own browser.
    return ($https !== '' && strtolower($https) !== 'off')
        || strtolower(trim(explode(',', $_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')[0])) === 'https';
}

/** Browsers allow the microphone and the screen on https and on this computer only. */
function is_secure(): bool {
    return is_https() || preg_match('/^(localhost|[a-z0-9.-]+\.localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i', $_SERVER['HTTP_HOST'] ?? '') === 1;
}

/** A form sent from another site. Older browsers and plain http do not send this header at all. */
function is_cross_site(): bool {
    return in_array($_SERVER['HTTP_SEC_FETCH_SITE'] ?? 'none', ['cross-site', 'same-site'], true);
}

function json_out(int $code, array $data): never {
    http_response_code($code);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_UNICODE);
    exit;
}

/** Errors go to the server log without paths: one of the folder names is a secret. */
function quiet_errors(): void {
    ini_set('display_errors', '0');
    ini_set('zlib.output_compression', '0');
    set_error_handler(function ($level, $text, $file, $line) {
        if (error_reporting() & $level) error_log('client-screen-recorder: PHP notice at line ' . $line);
        return true;
    });
    set_exception_handler(function ($e) {
        error_log('client-screen-recorder: ' . get_class($e) . ' at line ' . $e->getLine());
        if (!headers_sent()) http_response_code(500);
        exit;
    });
}
