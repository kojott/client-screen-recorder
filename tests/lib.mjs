// Helpers: throwaway containers for every way of running, and Chrome with a fake microphone, camera and screen.
import { chromium } from 'playwright-core';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');
export const PASSWORD = 'test-only-' + createHash('sha256').update(String(process.pid)).digest('hex').slice(0, 12);
export const tmp = mkdtempSync(path.join(tmpdir(), 'csr-test-'));
export const run = (cmd, args, opt = {}) => execFileSync(cmd, args, { maxBuffer: 1 << 29, stdio: ['ignore', 'pipe', 'pipe'], ...opt });
export const sh = (cmd, args) => run(cmd, args).toString().trim();
export const sleep = ms => new Promise(r => setTimeout(r, ms));
export const sha = data => createHash('sha256').update(data).digest('hex');
export const ok = (condition, what) => { if (!condition) throw new Error('NOT TRUE: ' + what); };
/** Waits in Node: the pages forbid eval, so playwright's own waitForFunction does not work on them. */
export async function until(check, what, ms = 20000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) { try { const r = await check(); if (r) return r; } catch { /* not yet */ } }
  throw new Error('waited in vain: ' + what);
}

const containers = [], networks = [], browsers = [];
export const port = () => 20000 + Math.floor(Math.random() * 20000);
export function container(name, args, image, cmd = []) {
  const c = `csr-test-${name}-${process.pid}-${containers.length}`;
  containers.push(c);
  sh('docker', ['run', '-d', '--name', c, ...args, image, ...cmd]);
  return c;
}
export function network(name) { const n = `csr-net-${name}-${process.pid}`; networks.push(n); sh('docker', ['network', 'create', n]); return n; }
export async function cleanUp() {
  await Promise.race([Promise.allSettled(browsers.map(b => b.close())), sleep(3000)]);   // a page with an unsent recording refuses to close
  if (process.env.KEEP) return console.log('kept:', containers.join(' '), tmp);
  if (containers.length) spawnSync('docker', ['rm', '-f', '-v', ...containers]);
  // On Linux the files made by the web servers belong to other users, only root may delete them.
  if (process.platform === 'linux') spawnSync('docker', ['run', '--rm', '-v', `${tmp}:/t`, 'nginx:stable-alpine', 'sh', '-c', 'rm -rf /t/*']);
  for (const n of networks) spawnSync('docker', ['network', 'rm', n]);
  rmSync(tmp, { recursive: true, force: true });
}

const hash = password => sh('php', ['-r', 'echo password_hash($argv[1], PASSWORD_BCRYPT);', password]);
/** Text of csr-config.php as the setup page makes it. */
export const configFile = (more = {}) => {
  const all = { password_hash: hash(PASSWORD), ...more };
  return `<?php\nreturn [\n${Object.entries(all).map(([k, v]) => `'${k}' => ${typeof v === 'number' ? v : `'${v}'`},`).join('\n')}\n];\n`;
};

// nginx as on a careless shared host: .htaccess ignored, folders listed, unknown files sent as they are.
const HOSTILE_NGINX = fpm => `server { listen 80; root /var/www/html; index index.php index.html index.htm; autoindex on;
  location ~ \\.php$ { fastcgi_pass ${fpm}:9000; include fastcgi_params; fastcgi_param SCRIPT_FILENAME $document_root$fastcgi_script_name; } }`;

/**
 * Starts the recorder. kind: apache (single file), nginx (single file, careless host), image (Docker image).
 * config: settings, or null for a server where nobody has set a password yet. Returns { c, base, dir, data }.
 */
export async function server(kind, name, { config = {}, tmpfs = '', face = kind === 'image', args = [], image } = {}) {
  const p = port();
  let c, dir = '', data;
  if (kind === 'image') {
    const env = config ? ['-e', 'CSR_PASSWORD=' + PASSWORD, ...Object.entries(config).flatMap(([k, v]) => ['-e', `CSR_${k.toUpperCase()}=${v}`])] : [];
    c = container(name, ['-p', `127.0.0.1:${p}:8080`, ...env, ...args], 'csr-test');
    data = '/data';
  } else {
    dir = path.join(tmp, `${name}-${containers.length}`, 'rec');
    mkdirSync(dir, { recursive: true });
    cpSync(path.join(ROOT, 'dist/recorder.php'), path.join(dir, 'recorder.php'));
    if (face) { mkdirSync(path.join(dir, 'csr-face')); for (const f of ['face.tflite', 'vision_bundle.mjs', 'vision_wasm_internal.js', 'vision_wasm_internal.wasm']) cpSync(path.join(ROOT, 'src/face', f), path.join(dir, 'csr-face', f)); }
    if (config) writeFileSync(path.join(dir, 'csr-config.php'), configFile(config));
    chmodSync(dir, 0o777);
    data = '/var/www/html/rec/csr-data';
    const mount = ['-v', `${path.dirname(dir)}:/var/www/html`, ...(tmpfs ? ['--tmpfs', `${data}:size=${tmpfs},uid=33,gid=33`] : [])];
    if (kind === 'apache') c = container(name, ['-p', `127.0.0.1:${p}:80`, ...mount, ...args], image || 'php:8.4-apache');
    else {
      const net = network(name + containers.length), conf = path.join(tmp, `${name}-${containers.length}.conf`);
      c = container(name + '-fpm', ['--network', net, ...mount], 'php:8.4-fpm');
      writeFileSync(conf, HOSTILE_NGINX(c));
      container(name + '-web', ['--network', net, '-p', `127.0.0.1:${p}:80`, '-v', `${path.dirname(dir)}:/var/www/html:ro`, '-v', `${conf}:/etc/nginx/conf.d/default.conf:ro`], 'nginx:stable-alpine');
    }
  }
  const origin = `http://localhost:${p}`, base = origin + (kind === 'image' ? '/' : '/rec/recorder.php');
  await until(async () => (await fetch(base)).status < 600, 'server ' + name);
  return { kind, c, base, origin, dir, data, port: p };
}
/** All files in the data folder, as the server sees them. */
export const files = s => sh('docker', ['exec', s.c, 'find', s.data, '-type', 'f']).split('\n').filter(Boolean);
export const readFile = (s, file) => run('docker', ['exec', s.c, 'cat', file]);

/** The owner in plain HTTP: signs in, creates links. */
export function owner(s) {
  let cookie = '';
  const call = async (body, headers = {}) => {
    const r = await fetch(s.base + '?admin', { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { cookie, ...headers }, body: body && new URLSearchParams(body) });
    for (const c of r.headers.getSetCookie()) if (c.startsWith('csr_admin=')) cookie = c.split(';')[0];
    return { status: r.status, headers: r.headers, text: await r.text() };
  };
  const token = async () => (await call()).text.match(/name="token" value="(\w+)"/)?.[1];
  return {
    call, token, get cookie() { return cookie; }, set cookie(v) { cookie = v; },
    signIn: async (password = PASSWORD) => (await call({ password })).status === 303,
    post: async (body, headers) => call({ token: await token(), ...body }, headers),
    async link(title = 'Test link', web = '') {
      if (!await token()) await this.signIn();
      const r = await this.post({ do: 'create', title, web });
      if (r.status !== 303) throw new Error('link not created: ' + r.status);
      return (await call()).text.match(/data-copy="\?k=(\w{32})"/)[1];
    },
  };
}

/** Chrome. slow: parts of 100 kB, so that an outage can be tested with a short recording. */
export async function browser(url, { slow = false, lang = 'en-US', args = [], context = {}, init, page: noPage, fakeUi = true } = {}) {
  const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-fake-device-for-media-stream', ...(fakeUi ? ['--use-fake-ui-for-media-stream', '--auto-accept-this-tab-capture'] : []), ...args] });
  browsers.push(b);
  const ctx = await b.newContext({ locale: lang, ...context }), p = await ctx.newPage();
  p.setDefaultTimeout(20000);
  p.foreign = []; p.blocked = [];
  p.on('request', q => { const u = q.url(); if (!/^(blob:|data:|about:)/.test(u) && /^http/.test(url) && new URL(u).origin !== new URL(url).origin) p.foreign.push(u); });
  p.on('console', m => { if (/Content Security Policy|Permissions policy/i.test(m.text())) p.blocked.push(m.text()); });
  p.on('pageerror', e => p.blocked.push('error: ' + e.message));
  if (init) await p.addInitScript(init);
  if (slow) await p.route(u => u.search.includes('k=') && !u.search.includes('a='), async r => {
    const res = await r.fetch(), html = await res.text();
    ok(html.includes('CHUNK = 900 * 1024') && html.includes('1000 * 2 ** attempt'), 'page can be changed for the test');
    await r.fulfill({ response: res, body: html.replace('CHUNK = 900 * 1024', 'CHUNK = 100 * 1024').replace('1000 * 2 ** attempt', '50 * 2 ** attempt') });
  });
  if (!noPage) await p.goto(url);
  return { b, p, ctx };
}
export const shown = (p, id, ms) => p.waitForSelector(`#${id}:not([hidden])`, { timeout: ms || 20000 });
export async function record(p, seconds, { cam = false } = {}) {
  await p.click('#b-mic');
  if (cam) await shown(p, 'cam-set'); else await p.uncheck('#cam-on');
  await p.click('#b-start'); await shown(p, 's-rec');
  await sleep(seconds * 1000);
  await p.click('#b-stop'); await shown(p, 's-review');
  return browserCopy(p);
}
/** Size and checksum of the recording in the browser, to compare with the stored file. */
export const browserCopy = p => p.evaluate(async () => ({ size: blob.size, sha: [...new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer()))].map(b => b.toString(16).padStart(2, '0')).join('') }));
export async function send(p, note = '') {
  if (note) await p.fill('#note', note);
  await p.click('#b-send'); await shown(p, 's-done', 60000);
  return p.inputValue('#link');
}
export const failed = p => p.waitForSelector('#error:not([hidden])', { timeout: 60000 }).then(e => e.textContent());

/** The newest stored recording: same bytes as in the browser, readable, with a length. */
export function stored(s, { size, sha: want }) {
  const video = files(s).filter(f => /\.(webm|mp4)$/.test(f)).sort((a, b) => path.basename(a) < path.basename(b) ? -1 : 1).at(-1);
  ok(video, 'the video is on the server');
  const bytes = readFile(s, video);
  ok(bytes.length === size && sha(bytes) === want, `stored byte for byte: ${bytes.length} = ${size}`);
  const local = path.join(tmp, path.basename(video));
  writeFileSync(local, bytes);
  const streams = sh('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,width,height', '-of', 'compact=p=0:nk=1', local]).replaceAll('\n', ' + ');
  ok(/video/.test(streams) && /audio/.test(streams), 'picture and sound: ' + streams);
  const seconds = Number(sh('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', local]));
  ok(seconds > 0, 'the file knows its length');
  return { video, local, streams, seconds, info: JSON.parse(readFile(s, video.replace(/\w+$/, 'json'))) };
}
export { existsSync, path };
