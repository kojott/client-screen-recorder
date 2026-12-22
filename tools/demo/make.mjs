// Makes docs/demo.mp4, docs/demo.webp and docs/img/*.png from the real recorder:
//   cd tests && npm ci && node ../tools/demo/make.mjs
// The website and the person are drawn, the microphone is a generated tone. Needs Docker, Chrome, ffmpeg and img2webp.
import http from 'node:http';
process.on('uncaughtException', async e => { console.error(e); await cleanUp(); process.exit(1); });
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT, PASSWORD, browser, cleanUp, owner, path, run, server, sh, shown, sleep, tmp, until } from '../../tests/lib.mjs';

const W = 1280, H = 800, BAR = 76, DEMO = path.join(ROOT, 'tools/demo'), DOCS = path.join(ROOT, 'docs');
mkdirSync(path.join(DOCS, 'img'), { recursive: true });
const font = readFileSync(path.join(ROOT, 'src/assets/font.woff2')).toString('base64');
sh('docker', ['build', '-q', '-f', ROOT + '/docker/Dockerfile', '-t', 'csr-test', ROOT]);
const site = http.createServer((q, r) => { r.setHeader('content-type', 'text/html'); r.end(readFileSync(path.join(DEMO, 'site/index.html'))); }).listen(0, '127.0.0.1');
const SITE = `http://localhost:${await new Promise(r => setTimeout(() => r(site.address().port), 100))}/`;

// The camera: the drawn person moves a little, blinks and talks. Four seconds that repeat.
const { p: draw } = await browser('about:blank', { context: { viewport: { width: 1280, height: 720 } } });
await draw.setContent(`<style>*{margin:0}body{width:1280px;height:720px;overflow:hidden;background:linear-gradient(100deg,#dfd3bf,#c9b99f 60%,#a8977d)}
  .shelf{position:absolute;right:60px;top:90px;width:330px;height:22px;background:#7d6244}.plant{position:absolute;right:120px;top:-20px;width:120px;height:112px;border-radius:60px 60px 10px 10px;background:#5d7f57}
  svg{position:absolute;left:330px;top:120px;width:600px;height:672px}</style><div class="shelf"></div><div class="plant"></div>${readFileSync(path.join(DEMO, 'person.svg'))}`);
for (let i = 0; i < 80; i++) {
  await draw.evaluate(i => {
    const a = i / 80 * 2 * Math.PI, svg = document.querySelector('svg'), talk = Math.abs(Math.sin(a * 7)) * (Math.sin(a * 2) > -.6 ? 1 : .15);
    svg.style.transform = `translate(${Math.sin(a) * 9}px,${Math.sin(a * 2) * 5}px) rotate(${Math.sin(a + 1) * 1.4}deg)`;
    document.getElementById('lids').style.opacity = [18, 19, 58, 59].includes(i) ? 1 : 0;
    document.getElementById('mouth').style.transform = `translateY(${316 * (1 - (.45 + talk * .65))}px) scaleY(${.45 + talk * .65})`;
  }, i);
  writeFileSync(path.join(tmp, `cam${String(i).padStart(3, '0')}.jpg`), await draw.screenshot({ type: 'jpeg', quality: 92 }));
}
run('ffmpeg', ['-v', 'error', '-framerate', '20', '-i', path.join(tmp, 'cam%03d.jpg'), '-c:v', 'mjpeg', '-q:v', '3', path.join(tmp, 'cam.mjpeg')]);
run('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', "aevalsrc='0.5*sin(2*PI*170*t)*abs(sin(5*t))*(0.4+0.6*abs(sin(1.7*t)))':d=8:s=48000", path.join(tmp, 'voice.wav')]);

const s = await server('image', 'demo'), CURSOR = `addEventListener('DOMContentLoaded', () => { if (location.port !== '${s.port}') return;
  const c = document.createElement('div'); c.innerHTML = '<svg width="30" height="36" viewBox="0 0 30 36"><path d="M3 2v26l7-6 5 11 6-3-5-10h9z" fill="#111" stroke="#fff" stroke-width="2.5"/></svg>';
  Object.assign(c.style, { position: 'fixed', left: 0, top: 0, zIndex: 99, pointerEvents: 'none', transform: 'translate(-50px,-50px)' }); document.body.append(c); window.demoPointer = c;
  addEventListener('mousemove', e => { c.style.transform = 'translate(' + (e.clientX - 3) + 'px,' + (e.clientY - 2) + 'px)'; }); });`;
const { b, p, ctx } = await browser('about:blank', { init: CURSOR, page: true, context: { viewport: { width: W, height: H }, colorScheme: 'light', permissions: ['camera', 'microphone'] },
  args: ['--auto-select-tab-capture-source-by-title=Loaf', '--use-file-for-fake-video-capture=' + path.join(tmp, 'cam.mjpeg'), '--use-file-for-fake-audio-capture=' + path.join(tmp, 'voice.wav')], fakeUi: false });

// Filming: a screenshot as often as Chrome manages, with its time.
let frames = [], filming = false, loop, at = { x: 640, y: 500 };
const scenes = [];
async function film(caption, page, act) {
  frames = []; filming = true; const from = Date.now(), n = scenes.length;
  loop = (async () => { while (filming) { const t = Date.now() - from, f = path.join(tmp, `s${n}-${frames.length}.jpg`); writeFileSync(f, await page.screenshot({ type: 'jpeg', quality: 95 })); frames.push([f, t]); await sleep(15); } })();
  await act(); filming = false; await loop;
  const end = Date.now() - from, list = path.join(tmp, `s${n}.txt`), out = path.join(tmp, `scene${n}.mp4`);
  writeFileSync(list, frames.map(([f, t], i) => `file '${f}'\nduration ${(((frames[i + 1]?.[1] ?? end) - t) / 1000).toFixed(3)}`).join('\n') + `\nfile '${frames.at(-1)[0]}'\n`);
  run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', list, '-vf', 'fps=20,format=yuv420p', '-c:v', 'libx264', '-crf', '12', out]);
  scenes.push([caption, out]);
}
async function glide(page, to, ms = 450) {
  const box = typeof to === 'string' ? await page.locator(to).first().boundingBox() : { x: to[0], y: to[1], width: 0, height: 0 }, x = box.x + box.width * .55, y = box.y + box.height * .6, from = { ...at }, start = Date.now();
  for (let k = 0; k < 1;) { k = Math.min(1, (Date.now() - start) / ms); const e = k * k * (3 - 2 * k); await page.mouse.move(from.x + (x - from.x) * e, from.y + (y - from.y) * e); await sleep(12); }
  at = { x, y };
}
const click = async (page, to) => { await glide(page, to); await sleep(120); await page.mouse.down(); await page.mouse.up(); };
const pointer = (page, show) => page.evaluate(show => { if (window.demoPointer) demoPointer.hidden = !show; }, show);
const shot = async (page, name, opt = {}) => { await pointer(page, false); await page.screenshot({ path: path.join(DOCS, 'img', name + '.png'), ...opt }); await pointer(page, true); };

const o = owner(s); await o.signIn(); await ctx.addCookies([{ name: 'csr_admin', value: o.cookie.split('=')[1], url: s.base }]);
await p.goto(s.base + '?admin'); await p.mouse.move(at.x, at.y);
await film('You create a link for a client', p, async () => {
  await sleep(300); await click(p, '#title'); await p.keyboard.type('New bakery website', { delay: 28 }); await click(p, '#web'); await p.keyboard.type('loafandlantern.example', { delay: 18 });
  await click(p, '.new-link button'); await p.waitForSelector('#links'); await click(p, '#links [data-copy]'); await sleep(900);
});
const k = await p.getAttribute('#links [data-copy]', 'data-copy');
// The invented address does not exist, so the website itself is opened by hand.
const web = await ctx.newPage(); await web.goto(SITE); await p.bringToFront(); await p.goto(s.base + k); await shown(p, 's-mic');
await film('They open it. No install, no account', p, async () => {
  await sleep(500); await click(p, '#b-mic'); await shown(p, 'cam-set'); await until(() => p.evaluate(() => !!(seen && detector)), 'face'); await sleep(700);
  await click(p, '.size.large'); await sleep(500); await p.mouse.move(at.x, at.y);
});
await sleep(900); await shot(p, 'recorder', { fullPage: true });
await web.setViewportSize({ width: W, height: H + 88 });   // Chrome's "sharing this tab" bar takes 88
await p.bringToFront(); await p.click('#b-start'); await shown(p, 's-rec'); await web.bringToFront(); at = { x: 900, y: 600 }; await web.mouse.move(at.x, at.y); await sleep(700);
await glide(web, '#order', 900); for (const [dx, dy] of [[50, -14], [96, 6], [40, 24], [-8, 6], [50, -14], [96, 6]]) { const c = await web.locator('#order').boundingBox(); await glide(web, [c.x + dx, c.y + dy], 230); } await sleep(700);
for (let i = 0; i < 22; i++) { await web.mouse.wheel(0, 22); await sleep(25); } await glide(web, '.card:nth-child(2) h2', 700); await glide(web, '.card:nth-child(3) h2', 600); await sleep(900);
await p.bringToFront(); await sleep(1500); await shot(p, 'recording'); await p.evaluate(() => $('b-stop').click()); await shown(p, 's-review'); at = { x: 700, y: 300 };
await film('One click sends it to your server', p, async () => {
  await sleep(300); await p.evaluate(() => scrollTo({ top: 400 })); await click(p, '#note'); await p.keyboard.type('Customers cannot find the order button.', { delay: 14 }); await click(p, '#b-send'); await shown(p, 's-done'); await sleep(300); await p.evaluate(() => scrollTo({ top: 0 })); await sleep(500); await click(p, '#b-copy'); await sleep(700);
});
await p.mouse.move(1270, 5); await sleep(200); await shot(p, 'sent');
const link = await p.inputValue('#link');
await p.goto(link); await until(() => p.evaluate(() => v.readyState >= 3), 'player'); at = { x: 640, y: 690 };
await film('You both get a link to watch it', p, async () => { await sleep(300); await p.evaluate(() => { v.muted = true; v.controls = true; return v.play(); }); await glide(p, [640, 420], 500); await sleep(3000); });

// Screenshots.
const still = async (page, second) => { await until(() => page.evaluate(() => v.readyState >= 1), 'video'); await page.evaluate(s => { v.currentTime = s; return new Promise(r => { v.onseeked = r; }); }, second); await sleep(1500); };
await p.emulateMedia({ colorScheme: 'dark' }); await p.goto(link); await still(p, 3); await shot(p, 'player-dark', { clip: { x: 0, y: 0, width: W, height: H } });
await o.link('Checkout, second round', 'shop.example.com'); await o.link('Newsletter template'); await p.emulateMedia({ colorScheme: 'light' }); await p.goto(s.base + '?admin'); await shot(p, 'owner', { fullPage: true });
const { p: phone } = await browser(link, { context: { viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, colorScheme: 'light', isMobile: true, hasTouch: true } }); await still(phone, 3); await shot(phone, 'player-phone');
const { p: cz } = await browser(s.base + k, { lang: 'cs-CZ', args: ['--use-file-for-fake-video-capture=' + path.join(tmp, 'cam.mjpeg'), '--use-file-for-fake-audio-capture=' + path.join(tmp, 'voice.wav')], context: { viewport: { width: W, height: H } } }); await cz.click('#b-mic'); await until(() => cz.evaluate(() => !!(seen && detector)), 'face'); await sleep(1500); await shot(cz, 'recorder-cs', { fullPage: true });
const fresh = await server('apache', 'setup', { config: null }), { p: setup } = await browser(fresh.base, { context: { viewport: { width: W, height: H } } }); await setup.click('#suggest'); await setup.evaluate(() => document.activeElement.blur()); await shot(setup, 'setup');

// The recording itself, as it was stored.
const stored = sh('docker', ['exec', s.c, 'sh', '-c', 'ls /data/*/r/*/*.webm']), raw = path.join(tmp, 'raw.webm'); writeFileSync(raw, run('docker', ['exec', s.c, 'cat', stored])); console.log('recording', sh('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', raw]));
scenes.splice(2, 0, ['They point and talk', raw, ['-ss', '0.6', '-t', '7.4']]);
// Captions in the recorder's own font, then everything together.
const { p: type } = await browser('about:blank', { context: { viewport: { width: W, height: BAR } } }); const parts = [];
for (const [i, [caption, file, cut = []]] of scenes.entries()) {
  await type.setContent(`<style>@font-face{font-family:F;font-weight:400 700;src:url(data:font/woff2;base64,${font})}*{margin:0}body{height:${BAR}px;background:#17212f;color:#edf1f6;font:700 32px/${BAR}px F;padding-left:34px;display:flex;gap:18px;align-items:center}i{flex:none;width:38px;height:38px;border-radius:50%;background:#ffb81c;color:#17212f;font:700 23px/38px F;text-align:center}</style><i>${i + 1}</i>${caption}`);
  await type.evaluate(() => document.fonts.ready); const png = path.join(tmp, `cap${i}.png`); await type.screenshot({ path: png }); const out = path.join(tmp, `part${i}.mp4`); parts.push(out);
  run('ffmpeg', ['-v', 'error', '-y', ...cut, '-i', file, '-i', png, '-filter_complex', `[0:v]${cut.length ? '' : 'setpts=PTS/1.25,'}fps=20,scale=${W}:${H}:force_original_aspect_ratio=decrease,pad=${W}:${H}:-1:0:0x17212f,setsar=1[v];[1:v]format=yuv420p,setsar=1[c];[c][v]vstack,format=yuv420p`, '-an', '-c:v', 'libx264', '-crf', '14', out]);
}
writeFileSync(path.join(tmp, 'all.txt'), parts.map(f => `file '${f}'`).join('\n'));
run('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'all.txt'), '-map_metadata', '-1', '-c:v', 'libx264', '-preset', 'slow', '-crf', '23', '-movflags', '+faststart', path.join(DOCS, 'demo.mp4')]);
mkdirSync(path.join(tmp, 'w')); run('ffmpeg', ['-v', 'error', '-i', path.join(DOCS, 'demo.mp4'), '-vf', 'fps=8,scale=860:-2:flags=lanczos', path.join(tmp, 'w/%04d.png')]);
run('sh', ['-c', `img2webp -loop 0 -lossy -q 62 -m 4 -d 125 '${tmp}'/w/*.png -o '${DOCS}/demo.webp'`]);
console.log(sh('sh', ['-c', `ls -l '${DOCS}' '${DOCS}/img'; ffprobe -v error -show_entries format=duration -of csv=p=0 '${DOCS}/demo.mp4'`]));
site.close(); await cleanUp(); process.exit(0);
