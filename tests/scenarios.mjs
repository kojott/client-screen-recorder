// Every scenario gets the kind of server (apache, nginx, image) and returns a short summary.
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { ROOT, PASSWORD, browser, browserCopy, configFile, container, existsSync, failed, files, network, ok, owner, path, port, readFile, record, run, send, server, sh, shown, sleep, stored, tmp, until } from './lib.mjs';

const get = async (url, headers = {}, method = 'GET', body) => {
  const r = await fetch(url, { headers, method, body, redirect: 'manual', signal: AbortSignal.timeout(20000) });
  const b = Buffer.from(await r.arrayBuffer());
  return { status: r.status, headers: r.headers, b, text: b.toString() };
};
const put = (s, file, data) => execFileSync('docker', ['exec', '-i', s.c, 'sh', '-c', `cat > '${file}'`], { input: data });
const rootOf = s => path.dirname(files(s).find(f => f.endsWith('/secret')));

/** The whole way: record with the camera, send with a nasty note, watch in a clean browser, seek, list, delete. */
export async function flow(kind) {
  const s = await server(kind, 'flow'), o = owner(s), k = await o.link('Feedback & <b>ideas</b>', 'example.com/shop');
  const { p, ctx } = await browser(s.base + '?k=' + k);
  ok(await p.getAttribute('#web', 'href') === 'https://example.com/shop' && (await p.textContent('#project')) === 'Feedback & <b>ideas</b>', 'title and website');
  const copy = await record(p, 5, { cam: true });
  ok(await p.evaluate(() => !camera && !mixer && $('cam').srcObject === null), 'the camera is off after recording');
  ok(await p.evaluate(() => !dispatchEvent(new Event('beforeunload', { cancelable: true }))), 'closing the page with an unsent recording warns');
  const nasty = 'Příliš žluťoučký <img src=x onerror="document.title=1"></p><script>document.title=2</script> & "end"';
  const link = await send(p, nasty), r = stored(s, copy);
  ok(await p.evaluate(() => dispatchEvent(new Event('beforeunload', { cancelable: true }))), 'no warning after sending');
  ok(r.info.note === nasty && r.info.size === copy.size && r.info.title === 'Feedback & <b>ideas</b>' && r.seconds > 3.5 && r.seconds < 12, `description, ${r.seconds} s, ${copy.size} B: ` + JSON.stringify(r.info));
  ok(!files(s).some(f => f.endsWith('.part')), 'no unfinished part left');
  ok(new RegExp(`^${s.base.replace(/[/.]/g, '\\$&')}\\?v=[0-9a-f]{32}$`).test(link) && !link.includes(k), 'link: ' + link);
  // A second recording in the same page, without the camera, ended by the browser's own Stop sharing.
  await p.click('#b-more'); await shown(p, 's-ready'); await p.uncheck('#cam-on'); await p.click('#b-start'); await shown(p, 's-rec'); await sleep(2500);
  await p.evaluate(() => screenStream.getVideoTracks()[0].dispatchEvent(new Event('ended')));
  await shown(p, 's-review'); const second = await browserCopy(p); await sleep(1100); const link2 = await send(p); stored(s, second);
  await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);     // last, because the grant takes every other permission away
  await p.click('#b-copy'); await until(async () => await p.textContent('#copied') === 'Link copied', 'copied'); ok(await p.evaluate(() => navigator.clipboard.readText()) === link2, 'clipboard');
  ok(!p.foreign.length && !p.blocked.length, 'recorder: nothing blocked, no other server: ' + [...p.foreign, ...p.blocked]);

  const { p: q } = await browser(link);
  await until(() => q.evaluate(() => v.readyState >= 2), 'video loads');
  const play = await q.evaluate(async () => { v.muted = true; const d = v.duration; v.currentTime = 3; await new Promise(r => v.onseeked = r); const at = v.currentTime; await v.play(); await new Promise(r => setTimeout(r, 900)); return { d, at, moved: v.currentTime - at }; });
  ok(play.d > 3.5 && play.d < 12 && play.at === 3 && play.moved > 0.4, 'plays and seeks: ' + JSON.stringify(play));
  ok(await q.textContent('.note p') === nasty && await q.title() === 'Feedback & <b>ideas</b>', 'note and title are only text');
  await q.setViewportSize({ width: 390, height: 800 }); ok(await q.evaluate(() => document.documentElement.scrollWidth <= 390), 'fits a phone');
  ok(!q.foreign.length && !q.blocked.length, 'player: nothing blocked: ' + [...q.foreign, ...q.blocked]);
  const html = (await get(link)).text; ok(!html.includes(k) && !html.includes(path.basename(r.video)) && !html.includes('csr-data'), 'the player tells neither the client link nor the file');

  const list = (await o.call()).text;
  ok(list.includes(link.split('?')[1]) && list.includes('Příliš žluťoučký &lt;img') && !list.includes('<b>ideas') && list.includes('Recordings: 2'), 'list of recordings');
  await o.post({ do: 'delete', code: k }); ok((await get(s.base + '?k=' + k)).status === 404 && (await get(`${s.base}?k=${k}&a=info`)).status === 403, 'deleted link is dead');
  ok((await get(link)).status === 200, 'the recording stays');
  sh('docker', ['exec', s.c, 'rm', r.video]); ok((await get(link)).status === 404 && (await get(link + '&file=1')).status === 404, 'deleted recording: 404');
  return `${r.streams}, ${r.seconds.toFixed(1)} s`;
}

/** Nobody has set a password: a stranger can do nothing. Then wrong passwords, forged forms, changed password. */
export async function firstStart(kind) {
  const s = await server(kind, 'first', { config: null }), before = () => kind === 'image' ? files(s).length : sh('ls', ['-A', s.dir]);
  const start = before();
  for (const q of ['', '?admin', '?k=' + '0'.repeat(32), '?v=' + '0'.repeat(32), '?setup', '?face=face.tflite']) {
    const r = await get(s.base + q); ok(!r.text.includes('name="token"') && !r.text.includes('type="password"') && /Set up your recorder|Choose a password first/.test(r.text), q + ' shows only the setup');
  }
  ok((await get(s.base + '?a=info')).status === 503 && (await get(s.base + '?a=chunk', {}, 'POST', 'x')).status === 503, 'no upload');
  ok((await get(s.base + '?admin', {}, 'POST', new URLSearchParams({ password: 'stranger-password' }))).headers.get('set-cookie')?.includes('csr_admin') !== true, 'no sign-in');
  ok(String(before()) === String(start), 'nothing was written to the disk');
  if (kind === 'image') {
    for (const [pw, text] of [['short', 'at least 12'], ['CHANGE-ME', 'at least 12']]) {
      const c = container('short', ['-p', `127.0.0.1:${s.port + 1}:8080`, '-e', 'CSR_PASSWORD=' + pw], 'csr-test');
      await until(async () => (await get(`http://localhost:${s.port + 1}/?admin`)).text.includes(text), pw + ' refused'); sh('docker', ['rm', '-f', '-v', c]);
    }
    return 'inert until CSR_PASSWORD is set, short passwords refused';
  }
  // The owner makes the file in the browser. A form on another site must not be able to do it for them.
  ok((await get(s.base, { 'sec-fetch-site': 'cross-site' }, 'POST', new URLSearchParams({ password: 'attacker-password' }))).status === 400, 'cross-site setup refused');
  ok((await get(s.base, {}, 'POST', new URLSearchParams({ password: 'short' }))).status === 400, 'short password refused');
  const { p } = await browser(s.base); await p.click('#suggest'); const suggested = await p.inputValue('#password'); ok(/^\w{5}(-\w{5}){3}$/.test(suggested), 'suggested: ' + suggested);
  const own = "My 'own' \\ $pass"; await p.fill('#password', own); await p.fill('#title', "O'Neil & Co \\");
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('form > button')]);
  ok(file.suggestedFilename() === 'csr-config.php' && !p.blocked.length, 'download: ' + p.blocked);
  const text = readFileSync(await file.path(), 'utf8'), target = path.join(s.dir, 'csr-config.php'); ok(!text.includes('own') && text.includes('$2y$'), 'only the hash is in the file');
  ok(String(before()) === String(start), 'the server still stored nothing');
  writeFileSync(target, '\ufeff' + text);                                    // Windows Notepad puts this mark there
  const o = owner(s); await until(async () => (await get(s.base)).text.includes("O&#039;Neil &amp; Co \\"), 'title from the setup');
  const wrong = Date.now(); let r = await o.call({ password: 'attacker-password' }); ok(r.status === 403 && r.text.includes('Wrong password') && Date.now() - wrong > 1900 && !o.cookie, 'wrong password is slow and refused');
  const from = Date.now(), burst = await Promise.all(Array.from({ length: 8 }, () => o.call({ password: 'attacker-password' })));
  const took = Date.now() - from, wrongs = burst.filter(b => b.text.includes('Wrong password')).length, busy = burst.filter(b => b.text.includes('Someone else')).length;
  ok(wrongs >= 1 && busy >= 1 && wrongs + busy === 8 && took > wrongs * 1950, `one attempt per two seconds, the rest is turned away: ${wrongs} wrong and ${busy} busy in ${took} ms`);
  ok((await o.call({ password: own }, { 'sec-fetch-site': 'cross-site' })).status === 403 && !o.cookie, 'cross-site sign-in refused');
  r = await o.call({ password: own }); const cookie = r.headers.getSetCookie().find(c => c.startsWith('csr_admin'));
  ok(r.status === 303 && /HttpOnly/i.test(cookie) && /SameSite=Strict/i.test(cookie) && !/secure/i.test(cookie), 'cookie: ' + cookie);
  const secure = (await get(s.base + '?admin', { 'x-forwarded-proto': 'https' }, 'POST', new URLSearchParams({ password: own }))).headers.getSetCookie().find(c => c.startsWith('csr_admin')); ok(/secure/i.test(secure), 'Secure behind https: ' + secure);
  const token = await o.token(); ok(token, 'signed in');
  for (const [body, headers] of [[{ do: 'create', title: 'x' }, {}], [{ do: 'create', title: 'x', token: '0'.repeat(64) }, {}], [{ do: 'create', title: 'x', token }, { 'sec-fetch-site': 'cross-site' }]]) ok((await o.call(body, headers)).status === 403, 'forged form refused');
  ok(!(await o.call()).text.includes('data-copy="'), 'no link was created'); await o.link('Real');
  const [until0, sig] = o.cookie.split('=')[1].split('.'), good = o.cookie;
  for (const c of [`${+until0 + 1}.${sig}`, `${until0}.${'0'.repeat(64)}`, '']) { o.cookie = 'csr_admin=' + c; ok(!await o.token(), 'forged cookie'); }
  o.cookie = good; ok(await o.token(), 'still signed in');
  writeFileSync(target, configFile()); await until(async () => !await o.token(), 'a new password signs everyone out'); ok(await o.signIn(), 'the new password works');
  const again = o.cookie; await o.post({ do: 'out' }); ok(o.cookie === 'csr_admin=' || o.cookie === 'csr_admin=deleted', 'signed out: ' + o.cookie); o.cookie = again; ok(!await o.token(), 'a copied cookie is dead after signing out');
  for (const [bad, message] of [["<?php return ['title' => 'x", 'cannot be read'], ["<?php return ['password_hash' => 'my plain password'];", 'not a password fingerprint'], ["<?php return ['title' => 'x'];", 'Set up your recorder']]) {
    writeFileSync(target, bad); await until(async () => { const { text } = await get(s.base + '?admin'); return text.includes(message) && !text.includes('name="token"'); }, 'broken settings: ' + message); }
  return 'inert before setup, setup in the browser, forged forms and cookies refused';
}

/** The owner deletes a recording in the browser; nobody else can, and nothing else disappears. */
export async function deleting(kind) {
  const s = await server(kind, 'deleting'), o = owner(s), k = await o.link('Two "takes" & more'), video = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(3000, 7)]), links = [];
  for (const id of ['1a', '2b'].map(x => x.repeat(16))) {
    ok((await get(`${s.base}?k=${k}&a=chunk&id=${id}&offset=0`, {}, 'POST', video)).status === 200, 'part');
    links.push(`${s.base}?v=${JSON.parse((await get(`${s.base}?k=${k}&a=finish&id=${id}`, {}, 'POST', JSON.stringify({ size: video.length, note: id }))).text).play}`);
  }
  const first = files(s).find(f => f.endsWith('1a.webm')), file = path.basename(first), before = files(s).sort().join(), body = { do: 'delete-recording', file }, token = await o.token(), same = what => ok(files(s).sort().join() === before, 'nothing deleted: ' + what);
  await get(s.base + '?admin', {}, 'POST', new URLSearchParams({ ...body, token })); same('signed out');
  for (const [b, h] of [[body, {}], [{ ...body, token: '0'.repeat(64) }, {}], [{ ...body, token }, { 'sec-fetch-site': 'cross-site' }]]) { ok((await o.call(b, h)).status === 403, 'forged form refused'); same('forged form'); }
  await get(`${s.base}?admin&${new URLSearchParams({ ...body, token })}`, { cookie: o.cookie }); same('GET');
  const root = rootOf(s), inside = first.slice(root.length + 1);
  for (const bad of ['', '*', '..', '../../secret', '../../links.json', '/etc/passwd', inside, first, '../' + inside.slice(2), file.replace('webm', 'json'), file.replace('webm', '*'), file.replace('.webm', '\0.webm'), file.replace('.webm', '')]) { ok((await o.post({ ...body, file: bad })).status === 303, 'unknown name: ' + bad); same(bad); }
  const { p, ctx } = await browser(s.base + '?admin', { page: true }); await ctx.addCookies([{ name: 'csr_admin', value: o.cookie.split('=')[1], url: s.base }]); await p.goto(s.base + '?admin');
  const button = p.locator('#recordings li', { hasText: '1a1a' }).locator('form button'); let asked = '';
  p.once('dialog', d => { asked = d.message(); d.dismiss(); }); await button.click(); await until(() => asked, 'question'); await sleep(300); ok(asked === 'Delete the recording “Two "takes" & more” for good? Its link will stop working at once. This cannot be undone.', asked); same('Cancel');
  p.once('dialog', d => d.accept()); await button.click(); await until(async () => await p.locator('#recordings li').count() === 1, 'one left in the list');
  ok((await get(links[0])).status === 404 && (await get(links[0] + '&file=1')).status === 404, 'the link is dead');
  const left = files(s), gone = before.split(',').filter(f => !left.includes(f)), code = links[0].split('v=')[1]; ok(gone.length === 3 && gone.every(f => f.includes('1a'.repeat(16)) || f.endsWith('/v/' + code)), 'video, description and link are gone: ' + gone);
  ok((await get(links[1])).status === 200 && (await get(links[1] + '&file=1')).b.equals(video) && (await get(s.base + '?k=' + k)).status === 200, 'the other recording and the client link stay');
  ok((await o.post(body)).status === 303 && !p.blocked.length, 'deleting twice does no harm');
  return 'video, data file and link gone, the other stays; 5 forged and 13 odd requests refused';
}

/** Tries to reach every stored file from outside, by its real path and by names worth guessing. */
export async function guessing(kind) {
  const s = await server(kind, 'guess', { config: kind === 'image' ? {} : { title: 'x' } }), o = owner(s), k = await o.link('Secret');
  const { p } = await browser(s.base + '?k=' + k); await record(p, 2); const link = await send(p, 'secret note');
  const half = 'ef'.repeat(16); const chunk = await get(`${s.base}?k=${k}&a=chunk&id=${half}&offset=0`, {}, 'POST', Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(5000)]));
  ok(chunk.status === 200, 'an unfinished upload exists');
  const all = files(s), root = path.basename(rootOf(s)); ok(/^[0-9a-f]{32}$/.test(root) && all.some(f => f.endsWith(half + '.part')), 'layout');
  const logs = execFileSync('sh', ['-c', `docker logs ${s.c} 2>&1`]).toString(); ok(!logs.includes(root), 'nor does the log');
  if (kind === 'image') ok(![k, link.split('v=')[1], PASSWORD].some(x => logs.includes(x)), 'the log contains no codes');
  const web = s.origin + (kind === 'image' ? '' : '/rec/csr-data'), guesses = ['', '/', '/.htaccess', '/index.php', '/.lock', '/links.json', '/secret', '/r/', '/v/', '/key.php', `/${half}.part`];
  if (kind === 'image') guesses.push('/_data/', '/_data/' + root + '/links.json', '/data/' + root + '/links.json');
  for (const g of guesses) { const r = await get(web + g); ok(!r.text.includes(root) && !/Index of|"title"|\$2y\$/.test(r.text) && !r.text.includes(half), `${g} -> ${r.status} tells nothing`); }
  if (kind === 'nginx') sh('docker', ['exec', s.c, 'chmod', '-R', 'a+rX', s.data]);      // the worst case: nginx may read everything
  const reached = [];
  for (const f of all) { const r = await get(web + f.slice(s.data.length)); if (r.status === 200 && r.b.length && !r.text.startsWith('<!DOCTYPE')) reached.push(path.relative(s.data, f)); }
  if (kind !== 'nginx') ok(!reached.length, 'files reachable even with the full path: ' + reached);
  else { ok(reached.length && reached.every(f => f.startsWith(root + '/') || f === '.htaccess'), 'outside the secret folder: ' + reached); const inside = await get(`${web}/${root}/`); ok(!inside.text.includes('links.json'), 'the secret folder is not listed'); }
  if (kind !== 'image') { const c = await get(s.origin + '/rec/csr-config.php'); ok(c.text === '', 'settings show nothing'); writeFileSync(path.join(s.dir, 'csr-config-old.php'), configFile()); ok((await get(s.origin + '/rec/csr-config-old.php')).text === '', 'nor do the renamed old ones'); if (kind === 'nginx') ok((await get(s.origin + '/rec/')).text.includes('Index of'), 'this server really lists folders'); }
  for (const page of [s.base, s.base + '?admin', s.base + '?k=' + k, link]) ok(!(await get(page, { cookie: o.cookie })).text.includes(root), 'no page tells the secret folder');
  return kind === 'nginx' ? 'only a name of 32 random characters stands between, and nothing reveals it' : 'refused even with the full path';
}

/** Video by direct requests: forged codes, ranges, headers. */
export async function ranges(kind) {
  const s = await server(kind, 'ranges'), o = owner(s); const k = await o.link(), root = rootOf(s), id = JSON.parse(readFile(s, root + '/links.json'))[k].id, name = '2026-01-02_03-04-05_' + 'ab'.repeat(16);
  const px = Buffer.from(Array.from({ length: 1000 }, (_, i) => i % 251)), code = 'c1'.repeat(16);
  run('docker', ['exec', ...(kind === 'image' ? [] : ['-u', '33']), s.c, 'mkdir', '-p', `${root}/r/${id}`]);
  put(s, `${root}/r/${id}/${name}.webm`, px); put(s, `${root}/r/${id}/secret.txt`, 'x'); put(s, `${root}/v/${code}`, `r/${id}/${name}.webm`);
  const url = `${s.base}?v=${code}&file=1`; let r = await get(url);
  ok(r.status === 200 && r.b.equals(px) && r.headers.get('accept-ranges') === 'bytes' && r.headers.get('content-type') === 'video/webm', 'whole file');
  for (const [h, v] of [['x-content-type-options', 'nosniff'], ['referrer-policy', 'no-referrer'], ['x-robots-tag', 'noindex, nofollow']]) ok(r.headers.get(h) === v, 'video header ' + h + ': ' + r.headers.get(h));
  ok(!r.headers.get('x-accel-redirect'), 'the inner path is not told'); const etag = r.headers.get('etag'); ok((await get(url, { 'If-None-Match': etag })).status === 304, '304');
  for (const [range, a, b] of [['bytes=0-1', 0, 1], ['bytes=100-199', 100, 199], ['bytes=990-', 990, 999], ['bytes=-10', 990, 999], ['bytes=500-99999', 500, 999], ['bytes=-5000', 0, 999]]) {
    r = await get(url, { Range: range }); ok(r.status === 206 && r.b.equals(px.subarray(a, b + 1)) && r.headers.get('content-range') === `bytes ${a}-${b}/1000`, `${range} ${r.status}`); }
  r = await get(url, { Range: 'bytes=1000-' }); ok(r.status === 416, '416');
  r = await get(url, { Range: 'bytes=0-1,5-6' }); ok(r.status === 200 && r.b.length === 1000, 'several ranges: whole file, ' + r.status);
  r = await get(url, { Range: 'bytes=0-1', 'If-Range': '"other"' }); ok(r.status === 200, 'If-Range of a changed file');
  r = await get(url, {}, 'HEAD'); ok(r.headers.get('content-length') === '1000', 'HEAD');
  put(s, `${root}/v/${'c'.repeat(32)}`, '../../../etc/passwd'); put(s, `${root}/v/${'d'.repeat(32)}`, `r/${id}/secret.txt`); put(s, `${root}/v/${'e'.repeat(32)}`, `r/../../../../etc/passwd`);
  for (const v of ['v=', 'v=' + '0'.repeat(32), 'v[]=' + code, `v=${code}%0a`, `v=${code.toUpperCase()}`, 'v=../r/x.webm', 'v=..%2fsecret', 'v=' + k, 'v=' + 'ab'.repeat(16), 'v=' + 'c'.repeat(32), 'v=' + 'd'.repeat(32), 'v=' + 'e'.repeat(32)])
    for (const q of [v, v + '&file=1']) { r = await get(`${s.base}?${q}`); ok(r.status === 404 && r.text.includes('not available') && !r.text.includes('root:'), `${q} -> ${r.status}`); }
  r = await get(`${s.base}?v=${code}`, { Host: 'evil.example' }); ok(!r.text.includes('evil.example'), 'Host is written nowhere');
  return '6 ranges, 24 forged requests';
}

/** The upload interface: wrong codes and contents, limits, repeated and simultaneous finish, storage problems. */
export async function api() {
  const s = await server('apache', 'api', { config: { max_file_mb: 2, max_link_mb: 3 }, tmpfs: '40m' }), o = owner(s), k = await o.link(), web = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(900 * 1024)]);
  const id = n => String(n).repeat(32), call = (a, q = {}, body, key = k) => get(`${s.base}?${new URLSearchParams({ k: key, a, ...q })}`, {}, body === undefined ? 'GET' : 'POST', body);
  for (const key of ['', 'x', '0'.repeat(32), k.toUpperCase(), k + '\n', k.slice(1)]) ok((await call('info', {}, undefined, key)).status === 403, 'wrong link ' + key);
  ok(JSON.parse((await call('info')).text).max_bytes === 2 * 1048576, 'info');
  for (const [q, body, status] of [[{ id: '../../x', offset: 0 }, web, 400], [{ id: id(1), offset: -1 }, web, 400], [{ id: id(1), offset: 'x' }, web, 400], [{ id: id(1), offset: 0 }, '', 413], [{ id: id(1), offset: 0 }, Buffer.alloc(1048577), 413],
    [{ id: id(1), offset: 0 }, '<?php echo 1;', 415], [{ id: id(1), offset: 500 }, web, 409], [{ id: id(1), offset: 1.9 * 1048576 | 0 }, web, 413]]) { const r = await call('chunk', q, body); ok(r.status === status, `chunk ${JSON.stringify(q)}: ${r.status}, expected ${status}`); }
  ok((await call('chunk', { id: id(1), offset: 0 })).status === 405 && (await call('nonsense', { id: id(1) }, 'x')).status === 400, 'method and action');
  ok((await call('chunk', { id: id(1), offset: 0 }, web)).status === 200 && (await call('chunk', { id: id(1), offset: 0 }, web)).status === 200, 'repeated part');
  ok((await call('chunk', { id: id(1), offset: web.length + 5 }, web)).status === 409, 'gap');
  const meta = JSON.stringify({ size: web.length, note: 'x' }); ok((await call('finish', { id: id(1) }, JSON.stringify({ size: 5 }))).status === 409 && (await call('finish', { id: id(1) }, 'x')).status === 400 && (await call('finish', { id: id(9) }, meta)).status === 400, 'wrong finish');
  const many = await Promise.all(Array.from({ length: 6 }, () => call('finish', { id: id(1) }, meta))); ok(many.every(r => r.status === 200) && new Set(many.map(r => JSON.parse(r.text).play)).size === 1, 'simultaneous finishes give one link');
  ok((await call('chunk', { id: id(1), offset: 0 }, web)).status === 200 && files(s).filter(f => f.endsWith('.webm')).length === 1, 'sent again: nothing doubled');
  ok((await call('chunk', { id: id(2), offset: 0 }, web)).status === 200 && (await call('chunk', { id: id(3), offset: 0 }, web)).status === 200 && (await call('chunk', { id: id(4), offset: 0 }, web)).status === 413, 'limit of one link');
  const dir = path.dirname(files(s).find(f => f.endsWith('.webm'))); sh('docker', ['exec', s.c, 'touch', '-d', '2 days ago', `${dir}/${id(2)}.part`]); await call('info'); ok(!files(s).some(f => f.includes(id(2))) && files(s).some(f => f.includes(id(3))), 'only the old unfinished part was removed');
  // Disk nearly full: 5 % stay free. Then a folder without permission.
  sh('docker', ['exec', s.c, 'sh', '-c', `rm ${dir}/*.part; head -c 36m /dev/zero > ${s.data}/fill`]); const tight = JSON.parse((await call('info')).text); ok(tight.error === 'full' && (await call('chunk', { id: id(5), offset: 0 }, web)).status === 200 && (await call('chunk', { id: id(5), offset: web.length }, web)).status === 413, 'free disk reserve: ' + JSON.stringify(tight));
  sh('docker', ['exec', s.c, 'sh', '-c', `rm ${s.data}/fill; chmod 555 ${dir}; chown root ${dir}`]); ok((await call('info')).status === 500 && (await call('chunk', { id: id(6), offset: 0 }, web)).status === 500, 'no permission is reported');
  const { p } = await browser(s.base + '?k=' + k); ok((await failed(p)).includes('cannot store recordings right now') && await p.isHidden('#s-mic'), 'and shown before recording');
  sh('docker', ['exec', s.c, 'sh', '-c', `chown www-data ${dir}; chmod 755 ${dir}; rm -rf ${s.data}/*/links.json; echo broken > $(ls -d ${s.data}/????????????????????????????????)/links.json`]);
  ok((await get(s.base + '?admin', { cookie: o.cookie })).status === 500 && (await o.call({ do: 'create', title: 'x', token: 'x' })).status !== 303 && readFile(s, rootOf(s) + '/links.json').toString().trim() === 'broken', 'an unreadable list of links is not overwritten');
  // At most 500 recordings of one link; a video without its description is listed; two secret folders stop everything.
  const t = await server('apache', 'api-2'), u = owner(t), k2 = await u.link(), root = rootOf(t), d2 = `${root}/r/${JSON.parse(readFile(t, root + '/links.json'))[k2].id}`, info = () => get(`${t.base}?k=${k2}&a=info`);
  sh('docker', ['exec', t.c, 'sh', '-c', `mkdir -p ${d2}; for i in $(seq 499); do echo x > ${d2}/2026-01-02_03-04-05_$(printf %032x $i).webm; done; chown -R www-data ${d2}`]);
  ok((await info()).status === 200, '499 recordings fit'); ok((await u.call()).text.includes('Recording without a link'), 'a video without its description is listed');
  sh('docker', ['exec', t.c, 'touch', `${d2}/2026-01-02_03-04-05_${id('a')}.webm`]); ok((await info()).status === 507 && (await get(`${t.base}?k=${k2}&a=chunk&id=${id('b')}&offset=0`, {}, 'POST', web)).status === 413, '500 is the limit');
  sh('docker', ['exec', t.c, 'sh', '-c', `cp -r ${root}/ ${t.data}/${'0'.repeat(32)}`]); const two = await get(t.base + '?admin'); ok(two.status === 500 && two.text.includes('only one folder') && !two.text.includes(path.basename(root)), 'two secret folders are refused, not guessed');
  return 'refusals, repeats, limits, reserve, permissions, 500 recordings, two folders';
}

/** Server dies while sending: a short outage heals itself, after a long one the recording can be saved and sent again. */
export async function outage() {
  const s = await server('apache', 'outage'), o = owner(s), k = await o.link(), { p } = await browser(s.base + '?k=' + k, { slow: true }), copy = await record(p, 8);
  ok(copy.size > 250000, 'long enough for several parts: ' + copy.size);
  let parts = 0; await p.route(u => u.search.includes('a=chunk'), async r => { parts++; if (parts === 2) sh('docker', ['stop', '-t', '0', s.c]); await r.continue(); });
  const offsets = []; p.on('requestfinished', q => { const u = new URL(q.url()); if (u.searchParams.get('a') === 'chunk') offsets.push(+u.searchParams.get('offset')); });
  await p.click('#b-send'); ok((await failed(p)).includes('Sending failed') && await p.isVisible('#s-review'), 'the page says so');
  const [file] = await Promise.all([p.waitForEvent('download'), p.click('#b-save')]); ok(readFileSync(await file.path()).length === copy.size, 'saved to the computer');
  sh('docker', ['start', s.c]); await until(async () => (await get(s.base)).status === 200, 'server is back'); await send(p); stored(s, copy); ok(offsets.filter(x => x === 0).length === 1, 'goes on where it stopped: ' + offsets);
  ok(await p.evaluate(() => mic.getTracks()[0].readyState === 'ended'), 'the microphone is off after sending');
  await p.click('#b-more'); const copy2 = (await shown(p, 's-ready'), await p.click('#b-start'), await shown(p, 's-rec'), await sleep(5000), await p.click('#b-stop'), await shown(p, 's-review'), await browserCopy(p)); parts = 10;
  let cut = 0; await p.route(u => u.search.includes('a=chunk'), r => ++cut < 3 ? r.abort() : r.fallback()); await send(p); ok(cut > 3, 'two lost requests'); stored(s, copy2);
  return 'saved, sent again from the same place, byte for byte';
}

/** The size limit ends the recording in time and the result can be sent. A full disk and a deleted link are named. */
export async function limits() {
  const small = await server('apache', 'small', { config: { max_file_mb: 1 } }), so = owner(small), k3 = await so.link(), { p: q } = await browser(small.base + '?k=' + k3, { init: "addEventListener('DOMContentLoaded', () => { const S = MediaRecorder.prototype.start; MediaRecorder.prototype.start = function () { S.call(this, 200); }; })" });
  await q.click('#b-mic'); await shown(q, 'cam-set'); await q.click('#b-start'); await shown(q, 's-rec'); await q.evaluate(() => { const pad = recorder.ondataavailable; recorder.ondataavailable = e => { got += 100000; pad(e); }; });
  await shown(q, 's-review', 30000); ok((await q.textContent('#error')).includes('longest length'), 'stopped at the limit'); const c3 = await browserCopy(q);
  await q.route(u => u.search.includes('a=chunk'), r => r.fulfill({ status: 413, body: '{"error":"full"}' }), { times: 1 }); await q.click('#b-send'); ok((await failed(q)).includes('no space left for this recording') && await q.isVisible('#b-save'), 'full disk'); await send(q); stored(small, c3);
  await q.click('#b-more'); await shown(q, 'cam-set'); await q.click('#b-start'); await shown(q, 's-rec'); await sleep(800); await q.click('#b-stop'); await shown(q, 's-review'); await so.post({ do: 'delete', code: k3 }); await q.click('#b-send'); ok((await failed(q)).includes('no longer valid'), 'deleted link');
  return 'limit, full disk, deleted link';
}

/** Camera: refused, lost connection of the microphone, sharing ended early, mixing failed, browser without support. */
export async function camera() {
  const s = await server('apache', 'camera'), o = owner(s), k = await o.link(), url = s.base + '?k=' + k, { p } = await browser(url), text = q => p.textContent(q);
  const wrapMix = code => p.evaluate(code => { const m = window.mix0 ??= mix; mix = async (...a) => { const t = await m(...a); eval; code === 'share' ? screenStream.getVideoTracks()[0].stop() : mic.getAudioTracks()[0].stop(); return t; }; }, code);
  p.on('dialog', d => d.accept());
  await p.click('#b-mic'); await shown(p, 'cam-set'); await wrapMix('share'); await p.click('#b-start'); ok((await failed(p)).includes('Screen sharing ended') && await p.evaluate(() => !mixer && !unsent) && await p.isVisible('#s-ready'), 'sharing ended early');
  await shown(p, 'cam-set'); await wrapMix('mic'); await p.click('#b-start'); await until(async () => (await text('#error')).includes('microphone was disconnected'), 'lost microphone'); ok(await p.isVisible('#s-mic') && await p.evaluate(() => !mixer && !unsent), 'no silent recording');
  await p.evaluate(() => { mix = async () => { throw 1; }; }); await p.click('#b-mic'); await shown(p, 'cam-set'); await p.dblclick('#b-start'); await shown(p, 's-rec'); ok((await text('#rec-cam')).includes('could not be added'), 'mixing failed, still recording'); await sleep(1500); await p.click('#b-stop'); await shown(p, 's-review');
  // The camera allowed only after it was switched off must not stay on.
  await p.evaluate(() => { const d = navigator.mediaDevices, g = d.getUserMedia.bind(d); d.getUserMedia = async c => { const s = await g(c); await new Promise(r => window.allow = r); window.late = s; return s; }; }); await p.click('#b-again');
  await until(() => p.evaluate(() => !!window.allow), 'request'); await p.click('#b-start'); ok((await failed(p)).includes('First allow the camera'), 'waits for the permission'); await p.uncheck('#cam-on'); await p.evaluate(() => allow()); await sleep(300); ok(await p.evaluate(() => !camera && late.getTracks()[0].readyState === 'ended'), 'late camera is off');
  const init = body => ({ init: `(() => { ${body} })()` });
  const [a, b, c, d] = await Promise.all([browser(url, init("const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = c => c.video ? Promise.reject(new DOMException('no', 'NotAllowedError')) : g(c)")),
    browser(url, init('delete window.MediaStreamTrackGenerator')), browser(url, init('delete MediaDevices.prototype.getDisplayMedia')), browser(url, init("navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError'))"))]);
  await a.p.click('#b-mic'); await until(async () => (await a.p.textContent('#cam-info')).includes('not allowed') && !await a.p.isChecked('#cam-on'), 'camera refused'); await a.p.click('#b-start'); await shown(a.p, 's-rec');
  await b.p.waitForSelector('#browser-note:not([hidden])'); await b.p.click('#b-mic'); await shown(b.p, 's-ready'); ok(await b.p.isHidden('#cam-box'), 'camera not offered'); await b.p.click('#b-start'); await shown(b.p, 's-rec');
  await shown(c.p, 's-elsewhere'); ok(await c.p.isHidden('#s-mic'), 'phone: open on a computer'); await d.p.click('#b-mic'); ok((await failed(d.p)).includes('blocked'), 'microphone refused');
  const { p: e } = await browser(url, init("navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotReadableError'))")); await e.click('#b-mic'); ok((await failed(e)).includes('another program'), 'microphone in use');
  return '9 situations';
}

/** Camera from a file with a drawn face: low, to the side, nobody, and without the optional files. Checks the circle in the stored video. */
export async function face() {
  const out = [], png = path.join(ROOT, 'tests/data/face.png');
  const one = async (name, x, y, { files: withFiles = true, corner = 'bl' } = {}) => {
    const s = await server('apache', 'face-' + name, { face: withFiles }), k = await owner(s).link(), cam = path.join(tmp, name + '.mjpeg');      // centre of the face in the picture: 187, 176 after scaling
    run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=0x9fb3bd:s=1280x720:r=20:d=1', '-i', png, '-filter_complex', x === null ? '[0]copy' : `[1]scale=iw*.75:-1[f];[0][f]overlay=${x - 187}:${y - 176}`, '-pix_fmt', 'yuvj420p', '-q:v', '3', cam]);
    const { p } = await browser(s.base + '?k=' + k, { args: ['--use-file-for-fake-video-capture=' + cam] });
    await p.click('#b-mic'); await shown(p, 'cam-set'); await p.check(`input[value=${corner}]`);
    if (x === null || !withFiles) {
      if (withFiles) await until(async () => (await p.textContent('#cam-tip')).includes('not in the picture'), 'nobody found'); else { await sleep(1500); ok((await p.textContent('#cam-tip')).includes('Drag'), 'hint without face files'); }
      const v = await p.evaluate(() => view); ok(v.cx === .5 && v.cy === .5 && v.s === .8, 'centre crop: ' + JSON.stringify(v));
      const c = await p.locator('#circle').boundingBox(); await p.mouse.move(c.x + c.width / 2, c.y + c.height / 2); await p.mouse.down(); await p.mouse.move(c.x + c.width / 2 + 20, c.y + c.height / 2); await p.mouse.up();
      const w = await p.evaluate(() => view); ok(w.cx < v.cx - .02, 'dragged by hand'); await p.focus('#circle'); await p.keyboard.press('ArrowLeft'); ok((await p.evaluate(() => view)).cx > w.cx, 'moved by the keyboard');
    } else { await until(() => p.evaluate(() => !!(seen && detector)), name + ': face found'); await sleep(2000); }
    await p.click('#b-start'); await shown(p, 's-rec'); const frozen = await p.evaluate(() => JSON.stringify(view)); const note = await p.textContent('#rec-cam'); await sleep(2500); ok(await p.evaluate(() => JSON.stringify(view)) === frozen, 'the crop does not move while recording');
    await p.click('#b-stop'); await shown(p, 's-review'); const copy = await browserCopy(p); await send(p); const r = stored(s, copy), [W, H] = r.streams.match(/(\d+)\|(\d+)/).slice(1).map(Number), d = Math.round(Math.min(W, H) * .26), m = Math.round(Math.min(W, H) * .025), shot = path.join(tmp, name + '.png');
    run('ffmpeg', ['-v', 'error', '-y', '-ss', '1.2', '-i', r.local, '-frames:v', '1', '-vf', `crop=${d}:${d}:${corner[1] === 'l' ? m : W - m - d}:${corner[0] === 't' ? m : H - m - d}`, shot]);
    if (withFiles) {
      const found = await p.evaluate(async data => { const i = new Image(); i.src = 'data:image/png;base64,' + data; await i.decode(); const c = new OffscreenCanvas(256, 256); c.getContext('2d').drawImage(i, 0, 0, 256, 256); const f = detector.detectForVideo(c, performance.now()).detections[0]?.boundingBox; return f && { x: (f.originX + f.width / 2) / 256, y: (f.originY + f.height / 2) / 256 }; }, readFileSync(shot).toString('base64'));
      if (x === null) ok(!found, 'no face'); else { ok(found && Math.abs(found.x - .5) < .1 && Math.abs(found.y - .52) < .13, `${name}: face in the middle of the circle ${JSON.stringify(found)}, ${r.streams}, ${r.seconds} s, crop ${frozen}, ${note}`); out.push(`${name} ${found.x.toFixed(2)}/${found.y.toFixed(2)}`); }
    }
    ok(!p.foreign.length && !p.blocked.length, `${name}: no other server, nothing blocked: ${[...p.foreign, ...p.blocked]}`);
  };
  await Promise.all([one('low', 640, 460), one('side', 330, 330, { corner: 'tr' }), one('nobody', null, null), one('nofiles', 640, 480, { files: false })]);
  return out.join(', ') + ', nobody and no files: by hand';
}

/** Languages: browser, switch, setting, fallback; the same keys and placeholders in all files. */
export async function langs() {
  const s = await server('apache', 'langs'), o = owner(s), k = await o.link(), of = async (accept, q = '', cookie = '') => (await get(`${s.base}?k=${k}${q}`, { 'accept-language': accept, cookie })).text.match(/<html lang="(\w+)"/)[1];
  for (const [a, want] of [['cs-CZ,cs;q=0.9,en;q=0.8', 'cs'], ['de,cs;q=0.5,en;q=0.4', 'cs'], ['en-GB,cs;q=0.5', 'en'], ['de-DE', 'en'], ['', 'en'], ['cs;q=0', 'en'], ['../../x', 'en']]) ok(await of(a) === want, `${a} -> ${want}`);
  ok(await of('en', '&lang=cs') === 'cs' && await of('cs', '&lang=../en') === 'cs' && await of('en', '', 'csr_lang=cs') === 'cs', 'switch and memory');
  const { p } = await browser(s.base + '?k=' + k, { lang: 'cs-CZ' }); await record(p, 2); const link = await send(p, 'x'); ok(await p.textContent('#done-heading') === 'Odesláno, děkujeme', 'Czech recorder');
  await p.goto(link); const date = await p.textContent('time'); ok(/^\d+\. \p{L}+ 20\d\d v \d+:\d\d$/u.test(date), 'Czech date: ' + date);
  await p.click('nav a[lang=en]'); ok(await p.textContent('.note h2') === 'Note' && p.url().includes('v='), 'switched, same recording'); await p.goto(s.base + '?k=' + k); ok(await p.textContent('h1') === 'Show what you mean', 'the choice is remembered');
  const forced = await server('apache', 'forced', { config: { lang: 'cs' } }); ok((await get(forced.base, { 'accept-language': 'en' })).text.includes('<html lang="cs"'), 'language from the settings');
  const read = l => JSON.parse(readFileSync(path.join(ROOT, `src/lang/${l}.json`))), en = read('en'), cs = read('cs'), vars = t => (t.match(/\{\w+\}/g) || []).sort().join();
  ok(Object.keys(en).join() === Object.keys(cs).join(), 'same keys in the same order'); for (const key in en) ok(vars(en[key]) === vars(cs[key]) && cs[key].trim(), 'placeholders ' + key);
  const code = sh('sh', ['-c', `cat '${ROOT}'/src/index.php '${ROOT}'/src/lib/*.php '${ROOT}'/src/assets/*.js`]), used = new Set([...code.matchAll(/['"]((?:common|rec|js|play|gone|bad|storage|setup|check|login|admin|mail)\.[a-z_0-9]+)['"]/g)].map(m => m[1]));
  for (const key of used) ok(key in en || key.endsWith('.js') || ['rec.corner_', 'rec.size_'].includes(key), 'unknown text ' + key); for (const key in en) ok(key === '_name' || used.has(key) || /^rec\.(corner|size)_/.test(key), 'unused text ' + key);
  return `${Object.keys(en).length} texts, ${date}`;
}

/** Settings: colour, logo, title; nonsense is ignored. A notification e-mail goes to PHP mail(). */
export async function settings() {
  const s = await server('apache', 'settings', { config: { title: 'Studio <i>Fox</i>', accent: '#1b3a8c', logo: 'logo.svg', email: 'owner@example.com' } });
  writeFileSync(path.join(s.dir, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg" width="90" height="30"><rect width="90" height="30"/></svg>');
  sh('docker', ['exec', s.c, 'sh', '-c', `printf 'sendmail_path = "cat > /tmp/mail"' > /usr/local/etc/php/conf.d/m.ini; chmod 777 /tmp; apachectl graceful`]); await sleep(800);
  const k = await owner(s).link('Žlutý web'), { p } = await browser(s.base + '?k=' + k + '&lang=cs'); const css = await p.evaluate(() => { const b = getComputedStyle($('b-mic')); return [b.backgroundColor, b.color, document.querySelector('.logo').naturalWidth, document.querySelector('.brand').textContent].join('|'); });
  ok(css === 'rgb(27, 58, 140)|rgb(255, 255, 255)|90|Studio <i>Fox</i>', 'look: ' + css); await record(p, 2); await send(p, 'Note'); const mail = await until(() => sh('docker', ['exec', s.c, 'cat', '/tmp/mail']), 'mail'); ok(mail.includes('To: owner@example.com') && mail.includes(Buffer.from('New recording: Žlutý web').toString('base64')), 'mail');
  writeFileSync(path.join(s.dir, 'csr-config.php'), configFile({ accent: 'red;}body{display:none', logo: 'https://example.com/x.png', lang: 'xx', max_file_mb: 'abc' })); await until(async () => (await get(s.base)).text.includes('--accent:#ffb81c'), 'new settings'); const html = (await get(s.base)).text; ok(!html.includes('display:none}') && !html.includes('example.com') && html.includes('--accent:#ffb81c'), 'nonsense ignored');
  const worst = Number(sh('php', ['-r', `require '${ROOT}/src/lib/views.php'; $l = function ($h) { $s = 0; foreach ([.2126, .7152, .0722] as $i => $w) { $c = hexdec(substr($h, 1 + 2 * $i, 2)) / 255; $s += $w * ($c <= .04045 ? $c / 12.92 : (($c + .055) / 1.055) ** 2.4); } return $s; }; $min = 99; for ($r = 0; $r < 256; $r += 5) for ($g = 0; $g < 256; $g += 5) for ($b = 0; $b < 256; $b += 15) { $h = sprintf('#%02x%02x%02x', $r, $g, $b); $x = $l($h) + .05; $y = $l(text_on($h)) + .05; $min = min($min, max($x, $y) / min($x, $y)); } echo $min;`])); ok(worst >= 4.5, 'contrast of the text on any colour: ' + worst);
  // Settings only some people use: data outside the website, a hash in Docker.
  const out = await server('apache', 'outside', { config: { data_dir: '/srv-rec/data' }, args: ['--tmpfs', '/srv-rec:uid=33,gid=33'] }); await owner(out).link(); ok(!existsSync(path.join(out.dir, 'csr-data')) && sh('docker', ['exec', out.c, 'ls', '/srv-rec/data']).match(/[0-9a-f]{32}/), 'data outside the website');
  const hashed = await server('image', 'hashed', { config: null, args: ['-e', 'CSR_PASSWORD_HASH=' + configFile().match(/'(\$2y[^']+)'/)[1]] }); ok(await owner(hashed).signIn(), 'hash in Docker');
  return 'colour with readable text, logo, title, e-mail';
}

/** Accessibility: axe on every page, light and dark; the whole recording with the keyboard only. */
export async function a11y() {
  const s = await server('apache', 'a11y'), fresh = await server('apache', 'a11y0', { config: null }), o = owner(s), k = await o.link('A title', 'https://example.com'), axe = readFileSync(path.join(ROOT, 'tests/node_modules/axe-core/axe.min.js'), 'utf8'); let checked = 0;
  const { p: keys } = await browser(s.base + '?k=' + k); const tab = async id => { for (let i = 0; i < 25; i++) { if (await keys.evaluate(() => document.activeElement.id) === id) return; await keys.keyboard.press('Tab'); } throw new Error('Tab never reached ' + id); };
  await shown(keys, 's-mic'); await tab('b-mic'); await keys.keyboard.press('Enter'); await shown(keys, 'cam-set'); await tab('cam-on'); await keys.keyboard.press('Space'); ok(await keys.isHidden('#cam-set'), 'camera off by the keyboard'); await tab('b-start'); await keys.keyboard.press('Enter'); await shown(keys, 's-rec'); await sleep(1500); await tab('b-stop'); await keys.keyboard.press('Enter'); await shown(keys, 's-review'); await tab('note'); await keys.keyboard.type('Typed'); await tab('b-send'); await keys.keyboard.press('Enter'); await shown(keys, 's-done');
  ok(await keys.evaluate(() => document.activeElement.id) === 'done-heading', 'the result is announced'); const link = await keys.inputValue('#link');
  const look = async scheme => {
    const { p, ctx } = await browser(s.base + '?k=' + k, { context: { colorScheme: scheme, bypassCSP: true, reducedMotion: 'reduce' } });
    const check = async what => { await p.evaluate(axe); const bad = await p.evaluate(async () => (await axe.run({ runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] })).violations.map(v => `${v.id}: ${v.nodes.map(n => n.target).join(' ')} ${v.nodes[0].any[0]?.message || ''}`)); checked++; ok(!bad.length, `${scheme} ${what}: ${bad.join(' | ')}`); };
    await shown(p, 's-mic'); await check('microphone'); await p.click('#b-mic'); await shown(p, 'cam-set'); await check('ready'); await p.click('#b-start'); await shown(p, 's-rec'); await sleep(1000); await check('recording'); await p.click('#b-stop'); await shown(p, 's-review'); await check('review'); await p.click('#b-send'); await shown(p, 's-done'); await check('sent');
    for (const [u, what] of [[link, 'player'], [s.base + '?v=x', 'gone'], [s.base, 'bad link'], [s.base + '?admin', 'sign-in'], [fresh.base, 'setup']]) { await p.goto(u); await check(what); }
    await ctx.addCookies([{ name: 'csr_admin', value: o.cookie.split('=')[1], url: s.base }]); await p.goto(s.base + '?admin'); await p.waitForSelector('#recordings'); await check('admin');
  };
  await Promise.all([look('light'), look('dark')]); return `${checked} pages without findings, keyboard only`;
}

/** Behind a proxy that ends https and gives the recorder a folder; once with the folder cut off, once passed on. */
export async function proxy(kind) {
  const net = network('proxy' + kind), s = await server(kind, 'behind', { args: ['--network', net] }), p1 = port(), inner = kind === 'image' ? `http://${s.c}:8080` : `http://${s.c}/rec`, own = kind === 'image' ? '' : 'recorder.php', conf = path.join(tmp, kind + 'proxy.conf');
  if (!existsSync(path.join(tmp, 'k.pem'))) run('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=recorder.test', '-keyout', path.join(tmp, 'k.pem'), '-out', path.join(tmp, 'c.pem')]);
  const block = readFileSync(path.join(ROOT, 'docs/nginx-proxy.conf'), 'utf8');
  writeFileSync(conf, `server { listen 443 ssl; server_name recorder.test; ssl_certificate /c.pem; ssl_certificate_key /k.pem;\n${block.replace('http://127.0.0.1:8080/', inner + '/')}\n${kind === 'image' ? block.replace('/record/', '/kept/').replace('http://127.0.0.1:8080/', inner) : ''}\nlocation / { default_type text/html; return 200 "main site"; } }`);
  container('proxy', ['--network', net, '-p', `127.0.0.1:${p1}:443`, '-v', `${conf}:/etc/nginx/conf.d/default.conf:ro`, '-v', `${tmp}/k.pem:/k.pem:ro`, '-v', `${tmp}/c.pem:/c.pem:ro`], 'nginx:stable-alpine');
  const origin = `https://recorder.test:${p1}`, opt = { args: ['--host-resolver-rules=MAP recorder.test 127.0.0.1'], context: { ignoreHTTPSErrors: true } };
  for (const folder of kind === 'image' ? ['/record/', '/kept/'] : ['/record/']) {
    const base = origin + folder + own, { p, ctx } = await browser('about:blank', { ...opt, page: true }); p.foreign.length = 0; await until(() => p.goto(base + '?admin'), 'proxy');
    ok(!(await p.content()).includes('would travel unprotected'), 'https is recognised'); await p.fill('#password', PASSWORD); await p.click('main button'); await p.fill('#title', 'Behind a proxy'); await p.click('.new-link button'); await p.waitForSelector('#links');
    const cookie = (await ctx.cookies()).find(c => c.name === 'csr_admin'); ok(cookie.secure && cookie.path === folder.slice(0, -1), 'cookie: ' + JSON.stringify([cookie.secure, cookie.path]));
    await p.evaluate(() => { navigator.clipboard.writeText = async text => { window.copiedLink = text; }; }); await p.click('#links [data-copy]'); const link = await until(() => p.evaluate(() => window.copiedLink), 'copied'); ok(link.startsWith(base + '?k='), 'client link: ' + link);
    await p.goto(link); const copy = await record(p, 2.5, { cam: true }), play = await send(p); ok(play.startsWith(base + '?v='), 'video link: ' + play); stored(s, copy);
    await p.goto(play); await until(() => p.evaluate(() => v.readyState >= 1 && v.duration > 1), 'plays'); await p.goto(origin); ok((await p.textContent('body')) === 'main site', 'the main site is untouched');
  }
  return kind === 'image' ? 'https, folder cut off and folder passed on' : 'https, folder';
}

/** Docker image: user, volumes, health, restart, stop, end when a part dies. */
export async function image() {
  const s = await server('image', 'image'), o = owner(s), k = await o.link('Stays');
  ok(sh('docker', ['exec', s.c, 'id', '-u']) === '1000', 'not root'); await until(() => sh('docker', ['inspect', '-f', '{{.State.Health.Status}}', s.c]) === 'healthy', 'healthy', 45000);
  sh('docker', ['restart', s.c]); await until(async () => (await get(s.base + '?k=' + k)).status === 200, 'data survive a restart');
  const t = Date.now(); sh('docker', ['stop', s.c]); ok(Date.now() - t < 6000 && sh('docker', ['inspect', '-f', '{{.State.ExitCode}}', s.c]) === '0', 'stops at once'); sh('docker', ['start', s.c]); await until(async () => (await get(s.base)).status === 200, 'starts again');
  sh('docker', ['exec', s.c, 'sh', '-c', 'kill $(cat /tmp/php-fpm.pid)']); await until(() => sh('docker', ['inspect', '-f', '{{.State.Running}}', s.c]) === 'false', 'ends when PHP dies');
  const dir = path.join(tmp, 'bind'), id = `${process.getuid()}:${process.getgid()}`; sh('mkdir', [dir]); const b = await server('image', 'bind', { args: ['--user', id, '-v', dir + ':/data'] }); const k2 = await owner(b).link(); ok(k2 && sh('ls', ['-A', dir]).split('\n').some(f => /^[0-9a-f]{32}$/.test(f)), 'own folder and user');
  const w = await server('image', 'readonly', { args: ['--tmpfs', '/data:uid=0,mode=755'] }); const r = await get(w.base + '?admin'); ok(r.status === 500 && r.text.includes('Recordings cannot be stored') && (await get(w.base + '?health')).status === 503 && execFileSync('sh', ['-c', `docker logs ${w.c} 2>&1`]).toString().includes('Cannot write to /data'), 'unwritable data are explained');
  const ro = await server('image', 'locked', { args: ['--read-only', '--tmpfs', '/tmp', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges'] }); ok(await owner(ro).link(), 'runs with a read-only system and no privileges');
  for (const [args, why] of [[['--user', '0:0'], 'does not run as root'], [['-v', '/dev/null:/etc/php84/php-fpm.conf:ro'], 'PHP did not start']]) { const c = container('fails', ['-e', 'CSR_PASSWORD=' + PASSWORD, ...args], 'csr-test'); await until(() => sh('docker', ['inspect', '-f', '{{.State.Running}} {{.State.ExitCode}}', c]) === 'false 1', why + ': the container ends'); ok(execFileSync('sh', ['-c', `docker logs ${c} 2>&1`]).toString().includes(why), why); }
  return 'user 1000, volume, own folder, health, clean stop';
}

/** Missing requirements and an older PHP; the built file is complete. */
export async function hosting() {
  const old = sh('docker', ['run', '--rm', '-v', `${ROOT}/dist:/d:ro`, 'php:7.4-cli', 'php', '/d/recorder.php']); ok(old.includes('needs PHP 8.1 or newer') && old.includes('7.4'), 'PHP 7.4: ' + old.slice(0, 80));
  const s = await server('apache', 'php81', { image: 'php:8.1-apache' }), k = await owner(s).link(), { p } = await browser(s.base + '?k=' + k); const copy = await record(p, 2); await send(p); stored(s, copy);
  const locked = await server('apache', 'locked', { config: {} }); sh('docker', ['exec', locked.c, 'sh', '-c', 'cd /var/www/html/rec && rm -rf csr-data && chmod 755 . && chown root .']);
  const r = await get(locked.base + '?admin'); if (process.platform === 'linux') ok(r.status === 500 && r.text.includes('Recordings cannot be stored'), 'unwritable folder'); else console.log('      hosting: the unwritable folder can be tested only on Linux (api and image test it in other ways)');
  const ip = Object.values(networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal)?.address, plain = (await get(s.base + '?admin', { Host: 'x' })).text; ok(plain, 'answers');
  const http = await new Promise((res, rej) => import('node:http').then(h => h.get({ host: '127.0.0.1', port: s.port, path: '/rec/recorder.php?admin', headers: { host: 'recorder.example' } }, m => { let t = ''; m.on('data', d => t += d); m.on('end', () => res(t)); }).on('error', rej))); ok(http.includes('would travel unprotected'), 'missing https is explained at sign-in');
  const first = readFileSync(path.join(ROOT, 'dist/recorder.php')); sh('php', [path.join(ROOT, 'tools/build.php')]); ok(first.equals(readFileSync(path.join(ROOT, 'dist/recorder.php'))), 'the same source gives the same file'); sh('sh', ['-c', `cd '${ROOT}/src/face' && shasum -a 256 -c SHA256SUMS`]); const hosts = [...readFileSync(path.join(ROOT, 'src/face/vision_bundle.mjs'), 'utf8').matchAll(/https?:\/\/[\w.-]+/g)].map(m => m[0]); ok(!hosts.length, 'the face library knows no other server: ' + hosts);
  return 'PHP 8.1 records, 7.4 explains';
}

/** Security headers of every page; the face files loosen the policy only for the recorder. */
export async function headers(kind) {
  const s = await server(kind, 'headers', { config: kind === 'image' ? {} : { title: 'x' } }), o = owner(s), k = await o.link(), check = async (url, capture, cookie = '', face = kind === 'image') => {
    const { headers: h, text } = await get(url, { cookie }), csp = h.get('content-security-policy') || '', nonce = csp.match(/style-src 'nonce-([^']+)'/)?.[1];
    ok(csp.startsWith("default-src 'none'") && /frame-ancestors 'none'/.test(csp) && /base-uri 'none'/.test(csp) && nonce && text.includes(`nonce="${nonce}"`) && !/unsafe-inline|https?:|\*/.test(csp), url + ' policy: ' + csp);
    ok(/wasm-unsafe-eval/.test(csp) === (capture && face) && h.get('x-frame-options') === 'DENY' && h.get('permissions-policy') === ['camera', 'microphone', 'display-capture'].map(f => `${f}=${capture ? '(self)' : '()'}`).join(', '), url + ' headers: ' + h.get('permissions-policy'));
    ok(h.get('x-content-type-options') === 'nosniff' && h.get('referrer-policy') === 'no-referrer' && h.get('cache-control') === 'no-store', url + ' common headers'); return nonce;
  };
  const a = await check(s.base + '?k=' + k, true), b = await check(s.base + '?k=' + k, true); ok(a !== b, 'a new nonce each time');
  for (const q of ['', '?admin', '?v=x']) await check(s.base + q, false); await check(s.base + '?admin', false, o.cookie);
  if (kind === 'apache') { const f = await server(kind, 'headersface', { face: true }); await check(f.base + '?k=' + await owner(f).link(), true, '', true); }
  const fresh = await server(kind, 'headers0', { config: null }); await check(fresh.base, false);
  return 'policy, frames, permissions';
}

/** Which scenario runs on which server. */
export const PLAN = [['flow', 'apache'], ['flow', 'nginx'], ['flow', 'image'], ['firstStart', 'apache'], ['firstStart', 'nginx'], ['firstStart', 'image'], ['guessing', 'apache'], ['guessing', 'nginx'], ['guessing', 'image'],
  ['deleting', 'apache'], ['deleting', 'nginx'], ['deleting', 'image'], ['ranges', 'apache'], ['ranges', 'nginx'], ['ranges', 'image'], ['headers', 'apache'], ['headers', 'nginx'], ['headers', 'image'], ['api'], ['outage'], ['limits'], ['camera'], ['face'], ['langs'], ['settings'], ['a11y'], ['proxy', 'apache'], ['proxy', 'image'], ['image'], ['hosting']];
