<?php

const SESSION_DAYS = 7;

/** Depends on the password and on the file 'session', so changing either signs everyone out. */
function auth_sign(string $text): string {
    return hash_hmac('sha256', $text, hash_hmac('sha256', config()['password'] . @file_get_contents(data_root() . '/session'), secret()));
}

/** Ends the sign-in on every device, so that a copied cookie is worth nothing. */
function sign_out(): void {
    if (!write_whole(data_root() . '/session', bin2hex(random_bytes(16)))) throw new StorageError('session');
    set_session('', 1);
}

/** The valid sign-in cookie, or ''. */
function session(): string {
    $cookie = $_COOKIE['csr_admin'] ?? '';
    if (!is_string($cookie) || !preg_match('/^(\d{10})\.[0-9a-f]{64}$/D', $cookie, $m) || (int) $m[1] < time()) return '';
    return hash_equals($m[1] . '.' . auth_sign('session' . $m[1]), $cookie) ? $cookie : '';
}

function set_session(string $value, int $expires): void {
    // No path: the browser then uses the folder the recorder runs in, which is right behind a proxy too.
    setcookie('csr_admin', $value, ['expires' => $expires, 'httponly' => true, 'samesite' => 'Strict', 'secure' => is_https()]);
}

/**
 * Tries to sign in. Returns '' or the key of an error message.
 * Attempts are taken one at a time and a wrong one costs everybody two seconds. There is no lockout,
 * because behind a proxy or from a script a stranger could use it to keep the owner out. Only four attempts may wait
 * at a time, otherwise somebody guessing would occupy PHP and stop clients from sending.
 */
function sign_in(string $password): string {
    $config = config();
    for ($i = 0; ; $i++) {
        if ($i === 4) return 'login.busy';
        $place = @fopen(data_root() . "/login-$i.lock", 'c');
        if (!$place) throw new StorageError('lock');
        if (flock($place, LOCK_EX | LOCK_NB)) break;
    }
    $lock = @fopen(data_root() . '/login.lock', 'c');
    if (!$lock) throw new StorageError('lock');
    for ($i = 0; !flock($lock, LOCK_EX | LOCK_NB); $i++) {
        if ($i >= 30) return 'login.busy';
        usleep(100000);
    }
    $right = $config['plain'] ? hash_equals($config['password'], $password) : password_verify($password, $config['password']);
    if (!$right) sleep(2);
    fclose($lock);
    if (!$right) return 'login.wrong';
    $expires = time() + SESSION_DAYS * 86400;
    set_session($expires . '.' . auth_sign('session' . $expires), $expires);
    return '';
}

function csrf_token(): string {
    return auth_sign('form' . session());
}

function csrf_ok(): bool {
    return !is_cross_site() && session() !== '' && hash_equals(csrf_token(), posted('token'));
}
