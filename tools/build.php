<?php
declare(strict_types=1);
// Builds dist/recorder.php, the whole application in one file: php tools/build.php
// The output depends only on the sources and VERSION, so the same version always gives the same file.

chdir(dirname(__DIR__));
$version = trim((string) file_get_contents('VERSION'));
$body = function (string $file): string {
    $code = str_replace("\r\n", "\n", (string) file_get_contents($file));
    if (strpos($code, "<?php\n") !== 0) throw new RuntimeException("$file must start with <?php");
    return trim(substr($code, 6)) . "\n";
};

$cases = '';
$files = array_merge(glob('src/assets/*'), glob('src/lang/*.json'));
sort($files, SORT_STRING);
foreach ($files as $file) {
    $data = (string) file_get_contents($file);
    $data = substr($file, -6) === '.woff2' ? base64_encode($data) : str_replace("\r\n", "\n", $data);
    if (preg_match('/^\s*CSR_END/m', $data)) throw new RuntimeException("$file contains CSR_END");
    $cases .= '        case ' . var_export(substr($file, 4), true) . ": return <<<'CSR_END'\n$data\nCSR_END;\n";
}
$codes = array_map(fn($f) => basename($f, '.json'), glob('src/lang/*.json'));
$bundle = "/** Text of an asset or language file; fonts come as base64. */\nfunction bundle(string \$name): string {\n    switch (\$name) {\n$cases    }\n    return '';\n}\n\n"
    . "/** Codes of the available languages. */\nfunction languages(): array {\n    return ['" . implode("', '", $codes) . "'];\n}\n";

$code = $body('src/index.php');
$code = str_replace("define('CSR_VERSION', 'dev');", "define('CSR_VERSION', '$version');", $code, $n);
if ($n !== 1) throw new RuntimeException('CSR_VERSION not found');
$code = preg_replace_callback("~^require __DIR__ \\. '/(lib/\\w+\\.php)';\n~m", function ($m) use ($body, &$bundle) {
    if ($m[1] === 'lib/bundle.php') return '';           // goes last, it is long
    return "\n// ---- $m[1] ----\n\n" . $body("src/$m[1]");
}, $code);
if (strpos($code, 'require __DIR__') !== false) throw new RuntimeException('a require was not replaced');
$code = str_replace("\nrun();\n", "\n// ---- texts, styles and scripts ----\n\n$bundle\nrun();\n", $code);

$licence = preg_replace('/^/m', '// ', trim((string) file_get_contents('LICENSE')));
$head = "<?php\n// Client Screen Recorder $version\n// Built from https://github.com/kojott/client-screen-recorder, do not edit; settings belong in csr-config.php.\n//\n"
    . preg_replace('/ +$/m', '', $licence) . "\n//\n// Contains the Familjen Grotesk font, SIL Open Font License 1.1, https://openfontlicense.org\n"
    . "// Copyright 2021 The Familjen Grotesk Project Authors\n\n";
if (!is_dir('dist')) mkdir('dist');
file_put_contents('dist/recorder.php', $head . $code);
echo 'dist/recorder.php ', filesize('dist/recorder.php'), ' bytes, sha256 ', hash_file('sha256', 'dist/recorder.php'), "\n";
