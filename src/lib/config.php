<?php

const CONFIG_DEFAULTS = [
    'password_hash' => '',
    'title' => 'Client Screen Recorder',
    'accent' => '#ffb81c',
    'logo' => '',
    'lang' => 'auto',
    'data_dir' => '',
    'max_file_mb' => 1500,
    'max_link_mb' => 20000,
    'email' => '',
];
const MIN_PASSWORD = 12;

/**
 * Settings from csr-config.php, overridden by CSR_* environment variables.
 * 'password' is a hash or (from the environment only) a plain password; '' means the recorder is not set up.
 * 'problem' is the key of a message about a broken configuration.
 */
function config(): array {
    static $config = null;
    if ($config !== null) return $config;
    $values = CONFIG_DEFAULTS;
    $problem = '';

    $file = CSR_DIR . '/csr-config.php';
    if (is_file($file)) {
        ob_start();                              // Windows Notepad may put an invisible mark before <?php
        try { $loaded = include $file; } catch (Throwable $e) { $loaded = null; }
        ob_end_clean();
        if (is_array($loaded)) $values = array_merge($values, array_intersect_key($loaded, $values));
        else $problem = 'setup.broken_config';
    }
    foreach ($values as $key => $value) {
        $env = getenv('CSR_' . strtoupper($key));
        if ($env !== false && $env !== '') $values[$key] = $env;
    }

    $plain = (string) getenv('CSR_PASSWORD');
    $hash = (string) $values['password_hash'];
    $values['password'] = '';
    if ($plain !== '') {
        if (strlen($plain) >= MIN_PASSWORD) $values['password'] = $plain;
        else $problem = 'setup.short_password';
    } elseif ($hash !== '') {
        if (password_get_info($hash)['algo']) $values['password'] = $hash;
        else $problem = 'setup.not_a_hash';
    }
    if ($problem !== '') $values['password'] = '';
    $values['plain'] = $plain !== '';
    $values['problem'] = $problem;

    if (!is_string($values['accent']) || !preg_match('/^#[0-9a-f]{6}$/iD', $values['accent'])) $values['accent'] = CONFIG_DEFAULTS['accent'];
    $values['title'] = (string) $values['title'];
    $values['max_file'] = max(1, (int) $values['max_file_mb']) * 1048576;
    $values['max_link'] = max(1, (int) $values['max_link_mb']) * 1048576;
    $values['data_dir'] = rtrim((string) $values['data_dir'], '/\\') ?: CSR_DIR . '/csr-data';
    return $config = $values;
}

/** The administrator's logo as a data: address, or ''. Only a local file, so that no page ever contacts another server. */
function logo_data(): string {
    $path = (string) config()['logo'];
    $types = ['svg' => 'svg+xml', 'png' => 'png', 'jpg' => 'jpeg', 'jpeg' => 'jpeg', 'webp' => 'webp'];
    $type = $types[strtolower(pathinfo($path, PATHINFO_EXTENSION))] ?? '';
    if ($path === '' || $type === '' || strpos($path, '://') !== false) return '';
    if ($path[0] !== '/' && !preg_match('/^[a-z]:/i', $path)) $path = CSR_DIR . '/' . $path;
    if (!is_file($path) || filesize($path) > 512 * 1024) return '';
    return "data:image/$type;base64," . base64_encode((string) file_get_contents($path));
}

/** Text of a new csr-config.php. */
function config_file(string $hash, string $title, string $accent, string $lang): string {
    $v = function (string $s) { return var_export($s, true); };
    return "<?php\n"
        . "// Settings of Client Screen Recorder. Upload this file next to recorder.php.\n"
        . "// Forgot the password? Rename this file to csr-config-old.php (it must end with .php), open the recorder, create a new one and copy its password_hash line here.\n"
        . "return [\n"
        . "    'password_hash' => {$v($hash)},\n"
        . "    'title' => {$v($title)},\n"
        . "    'accent' => {$v($accent)},   // main colour, #rrggbb\n"
        . "    'logo' => '',              // picture file next to recorder.php, for example 'logo.svg'\n"
        . "    'lang' => {$v($lang)},          // 'auto' = by the visitor's browser, or 'en', 'cs'\n"
        . "    'data_dir' => '',          // where recordings are stored; best outside the public folder, for example '/home/me/recordings'\n"
        . "    'max_file_mb' => 1500,     // longest recording; 1500 MB is over an hour\n"
        . "    'max_link_mb' => 20000,    // space for all recordings of one link\n"
        . "    'email' => '',             // where to announce a new recording; needs working mail() on the server\n"
        . "];\n";
}
