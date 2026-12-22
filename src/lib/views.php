<?php

/** Dark or white, whichever is easier to read on the given colour. */
function text_on(string $hex): string {
    $light = 0.0;
    foreach ([0.2126, 0.7152, 0.0722] as $i => $weight) {
        $c = hexdec(substr($hex, 1 + 2 * $i, 2)) / 255;
        $light += $weight * ($c <= 0.04045 ? $c / 12.92 : (($c + 0.055) / 1.055) ** 2.4);
    }
    // Dark blue or white where they reach the contrast 4.5 : 1, black in between.
    return $light > 0.242 ? '#17212f' : ($light > 0.179 ? '#000000' : '#ffffff');
}

/** Address of this page with another query, keeping it relative so that it works in any folder and behind any proxy. */
function same_page(array $change): string {
    $keep = [];
    foreach (['k', 'v', 'admin'] as $name) if (isset($_GET[$name]) && is_string($_GET[$name])) $keep[$name] = $_GET[$name];
    return '?' . http_build_query(array_merge($keep, $change));
}

/**
 * Prints a whole page. $page: title, body (HTML), script (name in assets/), texts (prefixes for the script),
 * data (for the script), csp (extra directives), capture (camera, microphone and screen allowed), class, code.
 */
function show_page(array $page): void {
    $nonce = base64_encode(random_bytes(12));
    $script = $page['script'] ?? '';
    $csp = ['default-src' => "'none'", 'img-src' => 'data:', 'font-src' => 'data:', 'style-src' => "'nonce-$nonce'",
        'script-src' => $script ? "'nonce-$nonce'" : "'none'", 'form-action' => "'self'", 'base-uri' => "'none'", 'frame-ancestors' => "'none'"];
    foreach ($page['csp'] ?? [] as $name => $value) $csp[$name] = str_replace('{nonce}', "'nonce-$nonce'", $value);
    http_response_code($page['code'] ?? 200);
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Frame-Options: DENY');
    header('Content-Security-Policy: ' . implode('; ', array_map(function ($n, $v) { return "$n $v"; }, array_keys($csp), $csp)));
    $allow = empty($page['capture']) ? '()' : '(self)';
    header("Permissions-Policy: camera=$allow, microphone=$allow, display-capture=$allow");

    $config = config();
    $accent = $config['accent'];
    $css = strtr(bundle('assets/app.css'), ['%FONT%' => bundle('assets/font.woff2'), '%ACCENT%' => $accent, '%ON-ACCENT%' => text_on($accent)]);
    $logo = logo_data();
    $icon = $logo ?: 'data:image/svg+xml;base64,' . base64_encode(str_replace('#ffb81c', $accent, bundle('assets/favicon.svg')));
    $data = '';
    if ($script) {
        $all = [];
        foreach ($page['texts'] ?? [] as $prefix) $all += texts_for($prefix);
        $data = json_encode(($page['data'] ?? []) + ['lang' => lang(), 'texts' => (object) $all], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP);
    }
    ?>
<!DOCTYPE html>
<html lang="<?= esc(lang()) ?>">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light dark">
<title><?= esc($page['title']) ?></title>
<link rel="icon" href="<?= $icon ?>">
<style nonce="<?= $nonce ?>">
<?= $css ?>
</style>
</head>
<body class="<?= esc($page['class'] ?? '') ?>">
<header class="top">
  <?php if ($logo): ?><img class="logo" src="<?= $logo ?>" alt=""><?php else: ?><?= bundle('assets/mark.svg') ?><?php endif ?>
  <span class="brand"><?= esc($config['title']) ?></span>
</header>
<main>
<?= $page['body'] ?>
</main>
<footer class="foot">
  <nav aria-label="<?= te('common.language') ?>">
<?php foreach (languages() as $code): ?>
    <a href="<?= esc(same_page(['lang' => $code])) ?>" lang="<?= $code ?>" hreflang="<?= $code ?>"<?= $code === lang() ? ' aria-current="true"' : '' ?>><?= esc(texts($code)['_name'] ?? $code) ?></a>
<?php endforeach ?>
  </nav>
  <?= $page['foot'] ?? '' ?>
</footer>
<?php if ($script): ?>
<script type="application/json" id="page-data"><?= $data ?></script>
<script nonce="<?= $nonce ?>">
<?= bundle('assets/common.js') . bundle("assets/$script") ?>
</script>
<?php endif ?>
</body>
</html>
<?php
}

/** One message in the screen: errors, dead links, a broken server. $more is HTML. */
function view_message(int $code, string $heading, string $text, string $more = '', string $foot = ''): void {
    show_page([
        'code' => $code, 'title' => $heading, 'class' => 'narrow', 'foot' => $foot,
        'body' => '<div class="screen" data-state="off"><h1>' . esc($heading) . '</h1><p>' . esc($text) . '</p>' . $more
            . '<div class="voice" aria-hidden="true"><b>?</b></div></div>',
    ]);
}

function view_bad_link(): void {
    // The same page for a missing, cut and unknown code, so nothing can be learned from it.
    view_message(isset($_GET['k']) ? 404 : 200, t('bad.heading'), t('bad.text'), '', '<a href="?admin">' . te('common.owner') . '</a>');
}

function view_storage_problem(): void {
    view_message(500, t('storage.heading'), t('storage.text'), '<p class="soft">' . te('storage.owner') . '</p>');
}

function view_recorder(array $link): void {
    $face = face_dir() !== null;
    $web = preg_match('~^https?://~i', $link['web']) ? $link['web'] : '';
    ob_start();
    ?>
<div class="lead">
  <p class="project" id="project"><?= esc($link['title']) ?></p>
  <h1><?= te('rec.heading') ?></h1>
  <ol class="steps">
    <li data-step="mic"><strong><?= te('rec.step_mic') ?></strong><span><?= te('rec.step_mic_how') ?></span></li>
    <li data-step="ready"><strong><?= te('rec.step_ready') ?></strong><span><?php if ($web): ?><a id="web" href="<?= esc($web) ?>" target="_blank" rel="noopener noreferrer"><?= te('rec.open_web') ?></a> <?= te('rec.come_back') ?> <?php endif ?><?= te('rec.step_ready_how') ?></span></li>
    <li data-step="rec"><strong><?= te('rec.step_rec') ?></strong><span><?= te('rec.step_rec_how') ?></span></li>
    <li data-step="review"><strong><?= te('rec.step_send') ?></strong><span><?= te('rec.step_send_how') ?></span></li>
  </ol>
</div>

<div class="screen" id="screen" data-state="off">
  <div class="alert" id="error" role="alert" hidden></div>
  <noscript><p><?= te('rec.no_script') ?></p></noscript>

  <section id="s-elsewhere" hidden>
    <h2><?= te('rec.phone_heading') ?></h2>
    <p><?= te('rec.phone_text') ?></p>
    <button id="b-copy-page"><?= te('common.copy') ?></button>
    <p class="soft" id="page-copied" role="status"></p>
  </section>

  <section id="s-mic" hidden>
    <h2><?= te('rec.mic_heading') ?></h2>
    <p><?= te('rec.mic_text') ?></p>
    <p class="soft" id="browser-note" hidden><?= te('rec.browser_note') ?></p>
    <button id="b-mic"><?= te('rec.mic_button') ?></button>
  </section>

  <section id="s-ready" hidden>
    <h2><?= te('rec.ready_heading') ?></h2>
    <p><?= te('rec.ready_text') ?></p>
    <div id="cam-box" hidden>
      <label class="switch"><span><?= te('rec.cam_switch') ?></span><input type="checkbox" role="switch" id="cam-on" checked aria-describedby="cam-why"></label>
      <p class="soft" id="cam-why"><?= te('rec.cam_why') ?></p>
      <p id="cam-info" role="status" hidden></p>
      <div id="cam-set" hidden>
        <div id="stage-frame"><div id="stage">
          <div id="corner" role="radiogroup" aria-label="<?= te('rec.corner') ?>">
<?php foreach (['tl', 'tr', 'bl', 'br'] as $corner): ?>
            <label class="spot <?= $corner[0] . ' ' . $corner[1] ?>"><input type="radio" name="corner" value="<?= $corner ?>" aria-label="<?= te('rec.corner_' . $corner) ?>"<?= $corner === 'br' ? ' checked' : '' ?>></label>
<?php endforeach ?>
          </div>
          <div id="circle" tabindex="0" role="group" aria-label="<?= te('rec.circle') ?>"><video id="cam" muted autoplay playsinline></video></div>
        </div></div>
        <div id="size" role="radiogroup" aria-label="<?= te('rec.size') ?>">
<?php foreach (['small' => '0.18', 'medium' => '0.26', 'large' => '0.36'] as $name => $size): ?>
          <label class="size <?= $name ?>" title="<?= te("rec.size_$name") ?>"><input type="radio" name="size" value="<?= $size ?>" aria-label="<?= te("rec.size_$name") ?>"<?= $name === 'medium' ? ' checked' : '' ?>><i></i></label>
<?php endforeach ?>
        </div>
        <p class="soft" id="cam-tip" role="status"></p>
      </div>
    </div>
    <button id="b-start"><?= te('rec.start') ?></button>
  </section>

  <section id="s-rec" hidden>
    <h2 class="recording"><?= te('rec.now') ?></h2>
    <p id="time" role="timer">0:00</p>
    <p><?= te('rec.now_text') ?></p>
    <p class="soft" id="rec-cam" role="status" hidden></p>
    <button class="stop" id="b-stop"><?= te('rec.stop') ?></button>
  </section>

  <section id="s-review" hidden>
    <h2><?= te('rec.review') ?></h2>
    <video id="preview" controls playsinline></video>
    <label for="note"><?= te('rec.note') ?></label>
    <textarea id="note" maxlength="5000" rows="3"></textarea>
    <div class="row">
      <button id="b-send"><?= te('rec.send') ?></button>
      <button class="second" id="b-again"><?= te('rec.again') ?></button>
      <button class="second" id="b-save" hidden><?= te('rec.save') ?></button>
    </div>
    <p class="soft"><?= te('rec.local') ?></p>
  </section>

  <section id="s-send" hidden>
    <h2><?= te('rec.sending') ?></h2>
    <p><?= te('rec.sending_text') ?></p>
    <progress id="progress" max="100" value="0" aria-label="<?= te('rec.progress') ?>"></progress>
  </section>

  <section id="s-done" hidden>
    <h2 id="done-heading" tabindex="-1"><?= te('rec.done') ?></h2>
    <p><?= te('rec.done_text') ?></p>
    <div id="link-box">
      <label for="link"><?= te('rec.link') ?></label>
      <input id="link" type="text" readonly>
      <div class="row">
        <button id="b-copy"><?= te('common.copy') ?></button>
        <a class="button second" id="open" target="_blank" rel="noopener noreferrer"><?= te('rec.open') ?></a>
      </div>
      <p class="soft" id="copied" role="status"></p>
    </div>
    <p class="soft"><?= te('rec.link_text') ?></p>
    <button class="plain" id="b-more"><?= te('rec.more') ?></button>
  </section>

  <div class="voice" id="voice" role="meter" aria-label="<?= te('rec.voice') ?>" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><b></b></div>
</div>
    <?php
    $csp = ['connect-src' => "'self'", 'media-src' => 'blob:', 'worker-src' => 'blob:', 'form-action' => "'none'"];
    // The face library loads its own script and WebAssembly.
    if ($face) $csp['script-src'] = "{nonce} 'strict-dynamic' 'wasm-unsafe-eval'";
    show_page(['title' => $link['title'], 'class' => 'recorder', 'body' => ob_get_clean(), 'script' => 'recorder.js', 'texts' => ['rec.', 'js.'],
        'capture' => true, 'csp' => $csp, 'data' => ['face' => $face]]);
}

function view_player(?string $file, string $code): void {
    if (!$file) {
        view_message(404, t('gone.heading'), t('gone.text'));
        return;
    }
    $info = recording_info($file);
    $title = (string) ($info['title'] ?? '') ?: t('play.title');
    $note = (string) ($info['note'] ?? '');
    $src = '?v=' . $code . '&amp;file=1';
    ob_start();
    ?>
<div class="caption">
  <h1><?= esc($title) ?></h1>
  <p class="soft"><?= date_tag($file) ?></p>
</div>
<div class="screen film">
  <video id="v" controls playsinline preload="metadata" src="<?= $src ?>" aria-label="<?= esc($title) ?>"></video>
</div>
<p class="alert" id="error" role="alert" hidden><?= te('play.failed') ?> <a href="<?= $src ?>" download><?= te('play.download') ?></a></p>
<?php if ($note !== ''): ?>
<section class="note"><h2><?= te('play.note') ?></h2><p><?= esc($note) ?></p></section>
<?php endif ?>
    <?php
    show_page(['title' => $title, 'class' => 'player', 'body' => ob_get_clean(), 'script' => 'player.js',
        'foot' => '<a href="' . $src . '" download>' . te('play.download') . '</a>',
        'csp' => ['media-src' => "'self'", 'form-action' => "'none'"]]);
}

/** Time a recording was stored, from its file name. The page script turns it into the visitor's own time and format. */
function date_tag(string $file): string {
    if (!preg_match('/^(\d{4}-\d\d-\d\d)_(\d\d)-(\d\d)/', basename($file), $m)) return '';
    return '<time datetime="' . "$m[1]T$m[2]:$m[3]Z" . '">' . "$m[1] $m[2]:$m[3] UTC" . '</time>';
}
