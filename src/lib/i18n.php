<?php

function texts(string $lang): array {
    static $cache = [];
    return $cache[$lang] ??= json_decode(bundle("lang/$lang.json"), true) ?: [];
}

/** ?lang= (remembered), then the remembered choice, then the setting, then the browser, then English. */
function lang(): string {
    static $lang = null;
    if ($lang !== null) return $lang;
    $known = languages();
    $asked = query('lang');
    if (in_array($asked, $known, true)) {
        setcookie('csr_lang', $asked, ['expires' => time() + 31536000, 'samesite' => 'Lax', 'secure' => is_https(), 'httponly' => true]);
        return $lang = $asked;
    }
    $saved = $_COOKIE['csr_lang'] ?? '';
    if (in_array($saved, $known, true)) return $lang = $saved;
    if (in_array(config()['lang'], $known, true)) return $lang = config()['lang'];
    $best = 0.0;
    $lang = 'en';
    foreach (explode(',', strtolower($_SERVER['HTTP_ACCEPT_LANGUAGE'] ?? '')) as $part) {
        if (!preg_match('/^\s*([a-z]{2,3})(?:-[a-z0-9-]+)?\s*(?:;\s*q=([0-9.]+))?\s*$/', $part, $m)) continue;
        $q = isset($m[2]) ? (float) $m[2] : 1.0;
        if ($q > $best && in_array($m[1], $known, true)) { $best = $q; $lang = $m[1]; }
    }
    return $lang;
}

/** Translated text, not escaped. Missing in the language: English, then the key itself. */
function t(string $key, array $vars = [], string $lang = ''): string {
    $text = texts($lang ?: lang())[$key] ?? texts('en')[$key] ?? $key;
    foreach ($vars as $name => $value) $text = str_replace('{' . $name . '}', (string) $value, $text);
    return $text;
}

/** Translated and escaped for HTML. */
function te(string $key, array $vars = []): string {
    return esc(t($key, $vars));
}

/** Texts a page script needs: all keys with the given prefix. */
function texts_for(string $prefix): array {
    $all = array_merge(texts('en'), texts(lang()));
    return array_filter($all, function ($key) use ($prefix) { return strpos($key, $prefix) === 0; }, ARRAY_FILTER_USE_KEY);
}
