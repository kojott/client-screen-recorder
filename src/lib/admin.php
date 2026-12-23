<?php

function size_text(int $bytes): string {
    return $bytes < 1048576 ? max(1, (int) round($bytes / 1024)) . ' kB' : round($bytes / 1048576, $bytes < 10485760 ? 1 : 0) . ' MB';
}

/** Bytes from a php.ini value such as 8M. */
function ini_bytes(string $value): int {
    $units = ['k' => 1024, 'm' => 1048576, 'g' => 1073741824];
    return (int) $value * ($units[strtolower(substr(trim($value), -1))] ?? 1);
}

/** Things that would stop recordings, as keys of messages. */
function problems(): array {
    $list = [];
    if (!is_secure()) $list[] = 'check.https';
    $dir = config()['data_dir'];
    $parent = $dir;
    while (!file_exists($parent) && dirname($parent) !== $parent) $parent = dirname($parent);
    if (!is_dir($parent) || !is_writable($parent)) $list[] = 'check.folder';
    $post = ini_bytes((string) ini_get('post_max_size'));
    if ($post > 0 && $post < MAX_CHUNK) $list[] = 'check.post';
    return $list;
}

function problem_list(): string {
    $html = '';
    $folder = config()['data_dir'];
    if (config()['password'] === '') $folder = basename($folder);      // strangers can see this page too
    foreach (problems() as $key) $html .= '<li>' . te($key, ['folder' => $folder, 'limit' => ini_get('post_max_size')]) . '</li>';
    return $html === '' ? '' : '<div class="alert"><strong>' . te('check.heading') . '</strong><ul>' . $html . '</ul></div>';
}

/**
 * The page before a password is set. It stores nothing: it only makes a settings file with a hash of the owner's
 * password, and the owner uploads it. Whoever can put a file on the server is the owner; a stranger gains nothing.
 */
function handle_setup(): void {
    $problem = config()['problem'];
    $docker = getenv('CSR_ACCEL') !== false;
    if ($docker) {
        view_message(503, t('setup.docker_heading'), t($problem ?: 'setup.docker_text'), '<pre><code>-e CSR_PASSWORD=…</code></pre>');
        return;
    }
    if ($problem) {
        view_message(503, t('setup.problem_heading'), t($problem), '<p>' . te('setup.start_again') . '</p>');
        return;
    }
    $error = '';
    if (($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        $password = $_POST['password'] ?? '';
        // A form on another site must not be able to hand the owner a file with somebody else's password.
        if (is_cross_site() || !is_secure()) $error = 'setup.not_safe';
        elseif (!is_string($password) || strlen($password) < MIN_PASSWORD) $error = 'setup.too_short';
        else {
            $accent = preg_match('/^#[0-9a-f]{6}$/iD', posted('accent')) ? posted('accent') : CONFIG_DEFAULTS['accent'];
            $lang = in_array(posted('language'), languages(), true) ? posted('language') : 'auto';
            $file = config_file(password_hash($password, PASSWORD_DEFAULT), cut(posted('title'), 80) ?: CONFIG_DEFAULTS['title'], $accent, $lang);
            header('Content-Type: application/octet-stream');
            header('Content-Disposition: attachment; filename="csr-config.php"');
            header('Content-Length: ' . strlen($file));
            header('Cache-Control: no-store');
            echo $file;
            return;
        }
    }
    ob_start();
    ?>
<div class="lead">
  <h1><?= te('setup.heading') ?></h1>
  <p><?= te('setup.text') ?></p>
  <ol class="steps">
    <li data-step="1" aria-current="step"><strong><?= te('setup.step1') ?></strong><span><?= te('setup.step1_how') ?></span></li>
    <li data-step="2"><strong><?= te('setup.step2') ?></strong><span><?= te('setup.step2_how') ?></span></li>
    <li data-step="3"><strong><a href="?admin"><?= te('setup.step3') ?></a></strong><span><?= te('setup.step3_how') ?></span></li>
  </ol>
</div>
<div class="screen" data-state="off">
  <?= problem_list() ?>
<?php if ($error): ?><p class="alert" role="alert"><?= te($error) ?></p><?php endif ?>
  <form method="post" id="setup">
    <label for="password"><?= te('setup.password') ?></label>
    <div class="row tight"><input id="password" name="password" type="text" required minlength="<?= MIN_PASSWORD ?>" maxlength="72" autocomplete="off" autocapitalize="off" spellcheck="false" aria-describedby="password-how">
    <button type="button" class="second" id="suggest"><?= te('setup.suggest') ?></button></div>
    <p class="soft" id="password-how"><?= te('setup.password_how') ?></p>
    <label for="title"><?= te('setup.title') ?></label>
    <input id="title" name="title" type="text" maxlength="80" value="<?= esc(CONFIG_DEFAULTS['title']) ?>">
    <div class="pair">
      <div><label for="accent"><?= te('setup.accent') ?></label><input id="accent" name="accent" type="color" value="<?= CONFIG_DEFAULTS['accent'] ?>"></div>
      <div><label for="language"><?= te('setup.language') ?></label><select id="language" name="language"><option value="auto"><?= te('setup.auto') ?></option>
<?php foreach (languages() as $code): ?><option value="<?= $code ?>"><?= esc(texts($code)['_name'] ?? $code) ?></option><?php endforeach ?></select></div>
    </div>
    <button><?= te('setup.download') ?></button>
  </form>
</div>
    <?php
    show_page(['title' => t('setup.heading'), 'class' => 'recorder', 'body' => ob_get_clean(), 'script' => 'setup.js', 'code' => $error ? 400 : 200]);
}

function view_login(string $error): void {
    $body = '<div class="screen" data-state="off"><h1>' . te('login.heading') . '</h1>'
        . (is_secure() ? '' : '<p class="alert">' . te('login.insecure') . '</p>')
        . ($error ? '<p class="alert" role="alert">' . te($error) . '</p>' : '')
        . '<form method="post" action="?admin"><label for="password">' . te('login.password') . '</label>'
        . '<input id="password" name="password" type="password" required autofocus autocomplete="current-password">'
        . '<button>' . te('login.button') . '</button></form></div>';
    show_page(['title' => t('login.heading'), 'class' => 'narrow', 'body' => $body, 'code' => $error ? 403 : 200]);
}

function handle_admin(): void {
    $post = ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST';
    $error = '';
    if (session() === '') {
        if ($post) {
            $password = $_POST['password'] ?? '';
            $error = is_cross_site() || !is_string($password) ? 'login.again' : sign_in($password);
            if ($error === '') { header('Location: ?admin', true, 303); return; }
        }
        view_login($error);
        return;
    }
    if ($post) {
        if (!csrf_ok()) { view_message(403, t('admin.expired'), t('admin.expired_text'), '<p><a href="?admin">' . te('admin.back') . '</a></p>'); return; }
        $do = posted('do');
        if ($do === 'out') {
            sign_out();
            header('Location: ?admin', true, 303);
            return;
        }
        if ($do === 'create') {
            $title = cut(posted('title'), 120);
            $web = posted('web');
            if ($web !== '' && !preg_match('~^[a-z][a-z0-9+.-]*:~i', $web)) $web = 'https://' . $web;
            if ($title === '') $error = 'admin.no_title';
            elseif ($web !== '' && (!preg_match('~^https?://[^\s/]+~i', $web) || strlen($web) > 2000)) $error = 'admin.bad_web';
            else {
                change_links(function (array $links) use ($title, $web) {
                    return $links + [bin2hex(random_bytes(16)) => ['id' => bin2hex(random_bytes(8)), 'title' => $title, 'web' => cut($web, 2000), 'created' => gmdate('c')]];
                });
            }
        }
        if ($do === 'delete') {
            change_links(function (array $links) { unset($links[posted('code')]); return $links; });
        }
        if ($do === 'delete-recording') delete_recording(posted('file'));
        if ($error === '') { header('Location: ?admin', true, 303); return; }
    }
    view_admin($error);
}

function view_admin(string $error): void {
    foreach (files_in(data_root() . '/r', '/^[0-9a-f]{16}$/D') as $dir) sweep($dir);
    $token = '<input type="hidden" name="token" value="' . csrf_token() . '">';
    $links = array_reverse(links(), true);
    $recordings = recordings();
    $count = array_count_values(array_column($recordings, 'link'));
    ob_start();
    ?>
<?= problem_list() ?>
<section aria-labelledby="h-links">
  <h1 id="h-links"><?= te('admin.links') ?></h1>
  <p class="soft"><?= te('admin.links_text') ?></p>
<?php if ($error): ?><p class="alert" role="alert"><?= te($error) ?></p><?php endif ?>
  <form method="post" action="?admin" class="screen new-link">
    <?= $token ?><input type="hidden" name="do" value="create">
    <div><label for="title"><?= te('admin.title') ?></label><input id="title" name="title" type="text" maxlength="120" required value="<?= $error ? esc(posted('title')) : '' ?>" placeholder="<?= te('admin.title_example') ?>"></div>
    <div><label for="web"><?= te('admin.web') ?></label><input id="web" name="web" type="text" inputmode="url" maxlength="2000" value="<?= $error ? esc(posted('web')) : '' ?>" placeholder="https://"></div>
    <button><?= te('admin.create') ?></button>
  </form>
<?php if ($links): ?>
  <ul class="list" id="links">
<?php foreach ($links as $code => $link): ?>
    <li>
      <div class="what"><strong><?= esc($link['title']) ?></strong><?php if ($link['web']): ?><span class="soft"><?= esc($link['web']) ?></span><?php endif ?>
        <span class="soft"><?= te('admin.count', ['n' => $count[$link['id']] ?? 0]) ?></span></div>
      <div class="row tight">
        <button type="button" data-copy="?k=<?= $code ?>" aria-label="<?= te('common.copy') ?>: <?= esc($link['title']) ?>"><?= te('common.copy') ?></button>
        <form method="post" action="?admin" data-confirm="<?= te('admin.delete_confirm') ?>"><?= $token ?><input type="hidden" name="do" value="delete"><input type="hidden" name="code" value="<?= $code ?>">
          <button class="plain" aria-label="<?= te('admin.delete') ?>: <?= esc($link['title']) ?>"><?= te('admin.delete') ?></button></form>
      </div>
    </li>
<?php endforeach ?>
  </ul>
<?php endif ?>
</section>
<section aria-labelledby="h-recordings">
  <h2 id="h-recordings"><?= te('admin.recordings') ?></h2>
<?php if (!$recordings): ?>
  <p class="soft"><?= te($links ? 'admin.none' : 'admin.none_yet') ?></p>
<?php else: ?>
  <ul class="list" id="recordings">
<?php foreach ($recordings as $r): ?>
    <li>
      <div class="what"><?php if ($r['play']): ?><a href="?v=<?= esc($r['play']) ?>" target="_blank" rel="noopener"><strong><?= esc($r['title']) ?></strong></a><?php else: ?><strong><?= te('admin.unfinished') ?></strong><?php endif ?>
        <span class="soft"><?= date_tag($r['file']) ?>, <?= size_text($r['bytes']) ?></span>
<?php if ($r['note'] !== ''): ?>        <span class="excerpt"><?= esc($r['note']) ?></span><?php endif ?>
        <details><summary><?= te('admin.details') ?></summary><p class="soft"><?= te('admin.file') ?> <code><?= esc('r/' . $r['link'] . '/' . $r['file']) ?></code><br><?= te('admin.browser') ?> <?= esc($r['browser']) ?></p></details></div>
      <div class="row tight">
<?php if ($r['play']): ?>        <button type="button" class="second" data-copy="?v=<?= esc($r['play']) ?>" aria-label="<?= te('admin.copy_video') ?>: <?= esc($r['title']) ?>"><?= te('admin.copy_video') ?></button>
<?php endif ?>
        <form method="post" action="?admin" data-confirm="<?= te('admin.delete_recording_confirm', ['title' => $r['title'] ?: t('admin.unfinished')]) ?>"><?= $token ?><input type="hidden" name="do" value="delete-recording"><input type="hidden" name="file" value="<?= esc($r['file']) ?>">
          <button class="plain" aria-label="<?= te('admin.delete_recording') ?>: <?= esc($r['title'] ?: t('admin.unfinished')) ?>"><?= te('admin.delete_recording') ?></button></form>
      </div>
    </li>
<?php endforeach ?>
  </ul>
<?php endif ?>
</section>
<p class="soft" id="copied" role="status"></p>
    <?php
    $out = '<div><form method="post" action="?admin">' . $token . '<input type="hidden" name="do" value="out"><button class="plain">' . te('admin.out') . '</button></form><span class="soft">'
        . esc(CSR_VERSION) . '</span></div>';
    show_page(['title' => t('admin.links'), 'class' => 'admin', 'body' => ob_get_clean(), 'script' => 'admin.js', 'texts' => ['js.copied', 'js.copy_help'], 'foot' => $out]);
}
