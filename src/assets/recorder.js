// The recording itself: microphone -> choose the camera corner -> record -> check -> send in parts.
const key = new URLSearchParams(location.search).get('k') || '';
const CHUNK = 900 * 1024;          // below the default nginx limit (1 MB)
let mic, screenStream, recorder, chunks = [], got = 0, blob, previewUrl, uploadId, arrived = 0, timer, started, meterCtx, meterTimer, maxBytes = Infinity;
const TITLE = document.title;
let unsent = false;
let camera = null, mixer = null, camTry = 0, camWaiting = false;

const STEPS = ['mic', 'ready', 'rec', 'review'];
function show(id) {
  for (const s of document.querySelectorAll('#screen section')) s.hidden = s.id !== id;
  const step = { 's-send': 'review', 's-done': 'done' }[id] || id.slice(2), at = step === 'done' ? 4 : STEPS.indexOf(step);
  document.querySelectorAll('.steps li').forEach((li, i) => {
    li.classList.toggle('past', i < at);
    if (i === at) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
  });
  $('screen').dataset.state = { ready: 'on', rec: 'rec', done: 'done' }[step] || 'off';
  if (step !== 'ready' && step !== 'rec') level(0);
}
function level(value) {              // the circle in the corner grows with the voice
  $('voice').style.setProperty('--level', value.toFixed(2));
  $('voice').setAttribute('aria-valuenow', Math.round(value * 100));
}
function fail(text) { $('error').textContent = text; $('error').hidden = !text; }
function api(action, extra = {}) {
  return '?' + new URLSearchParams({ k: key, a: action, ...extra });
}
addEventListener('beforeunload', e => { if (unsent) e.preventDefault(); });

async function init() {
  if (!isSecureContext) return fail(t('js.no_https'));
  if (!navigator.mediaDevices?.getDisplayMedia || !window.MediaRecorder) return show('s-elsewhere');
  const policy = document.permissionsPolicy || document.featurePolicy;
  if (policy && !['microphone', 'display-capture'].every(f => policy.allowsFeature(f))) return fail(t('js.blocked'));
  try {
    const r = await fetch(api('info'));
    if (!r.ok) return fail(t(r.status === 403 ? 'js.bad_link' : r.status === 507 ? 'js.full' : 'js.server'));
    maxBytes = (await r.json()).max_bytes || Infinity;
    $('browser-note').hidden = canCamera;      // Chrome and Edge
    show('s-mic');
  } catch { fail(t('js.offline')); }
}

// The camera is added to the video in a worker, which only Chrome and Edge can do. Elsewhere it is not offered.
const canCamera = !!(window.MediaStreamTrackProcessor && window.MediaStreamTrackGenerator && window.OffscreenCanvas);
const MARGIN = 0.025;               // margin and diameter of the circle are fractions of the shorter side of the video
const picked = name => document.querySelector(`input[name=${name}]:checked`).value;

function ready() { show('s-ready'); startCamera(); }

function placePreview() {
  $('stage').dataset.corner = picked('corner'); $('stage').style.setProperty('--d', picked('size'));
}
$('corner').onchange = $('size').onchange = placePreview;

// Camera crop: centre and side of a square as fractions of the picture. A face is found automatically (with the
// optional csr-face files); the picture can also be moved by hand. The crop is frozen when recording starts.
const WIDE = { cx: 0.5, cy: 0.5, s: 0.8 }, MIN_SIDE = 0.6;   // a tighter crop of a 1280x720 camera would not be sharp
let view = WIDE, target = WIDE, manual = false, detector = null, detectorLoad = null, detectorAt = 0, seen = 0;

function fit({ cx, cy, s }) {         // the crop never leaves the picture
  const w = $('cam').videoWidth || 16, h = $('cam').videoHeight || 9, c = Math.min(w, h) * s / 2;
  const clamp = (v, half) => Math.min(1 - half, Math.max(half, v));
  return { cx: clamp(cx, c / w), cy: clamp(cy, c / h), s };
}

// About 10 MB, loaded only with the camera on. Without it the crop stays in the middle and can be moved by hand.
async function loadDetector() {
  if (!DATA.face) return;
  const file = name => new URL('?face=' + name, location.href).href;
  try {
    const { FaceDetector } = await import(file('vision_bundle.mjs'));
    detector = await FaceDetector.createFromOptions(
      { wasmLoaderPath: file('vision_wasm_internal.js'), wasmBinaryPath: file('vision_wasm_internal.wasm') },
      { baseOptions: { modelAssetPath: file('face.tflite'), delegate: 'CPU' }, runningMode: 'VIDEO' });
    detectorAt = performance.now();
  } catch { detector = null; }
}

function findFace(now) {
  const w = $('cam').videoWidth, h = $('cam').videoHeight;
  const face = detector.detectForVideo($('cam'), now).detections.map(d => d.boundingBox).sort((a, b) => b.height - a.height)[0];
  if (!face) return;
  seen = now;
  const min = Math.min(w, h), s = Math.min(1, Math.max(MIN_SIDE, face.height / min / 0.42));
  // The face box leaves out the hair, so its centre belongs slightly below the centre of the circle.
  const next = fit({ cx: (face.originX + face.width / 2) / w, cy: (face.originY + face.height / 2 - 0.05 * s * min) / h, s });
  const moved = Math.hypot((next.cx - target.cx) * w, (next.cy - target.cy) * h) / (min * s);
  if (moved > 0.05 || Math.abs(next.s - target.s) > 0.08) target = next;   // small movements do not shake the picture
}

function followFace() {
  const mine = camTry, from = performance.now(); let last = from, looked = 0;
  seen = 0; target = manual ? view : WIDE; view = fit(target);
  detectorLoad ??= loadDetector();
  const frame = now => {
    if (mine !== camTry || !camera) return;
    requestAnimationFrame(frame);
    const v = $('cam'), dt = now - last; last = now;
    if (mixer || !v.videoWidth) return;
    if (detector && !manual && now - looked > 200) {
      looked = now;
      try { findFace(now); } catch { detector = null; }
    }
    const k = manual ? 1 : 1 - Math.exp(-dt / 250), go = fit(target);
    view = fit({ cx: view.cx + (go.cx - view.cx) * k, cy: view.cy + (go.cy - view.cy) * k, s: view.s + (go.s - view.s) * k });
    const side = Math.min(v.videoWidth, v.videoHeight) * view.s;
    v.style.width = v.videoWidth / side * 100 + '%'; v.style.height = v.videoHeight / side * 100 + '%';
    v.style.left = (0.5 - view.cx * v.videoWidth / side) * 100 + '%'; v.style.top = (0.5 - view.cy * v.videoHeight / side) * 100 + '%';
    const lost = detector && !manual && now - Math.max(from, detectorAt, seen) > 4000;
    const tip = t(lost ? 'js.no_face' : 'js.camera_tip');
    if ($('cam-tip').textContent !== tip) $('cam-tip').textContent = tip;
  };
  requestAnimationFrame(frame);
}

function shift(dx, dy) {              // by how many circle diameters to move the picture
  if (mixer || !camera || !$('cam').videoWidth) return;
  const w = $('cam').videoWidth, h = $('cam').videoHeight, side = Math.min(w, h) * view.s;
  manual = true; target = view = fit({ cx: view.cx - dx * side / w, cy: view.cy - dy * side / h, s: view.s });
}
let dragX = 0, dragY = 0;
$('circle').onpointerdown = e => { $('circle').setPointerCapture(e.pointerId); dragX = e.clientX; dragY = e.clientY; };
$('circle').onpointermove = e => {
  if (!$('circle').hasPointerCapture(e.pointerId)) return;
  shift((e.clientX - dragX) / $('circle').clientWidth, (e.clientY - dragY) / $('circle').clientWidth);
  dragX = e.clientX; dragY = e.clientY;
};
$('circle').onkeydown = e => {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (d) { e.preventDefault(); shift(d[0] * 0.05, d[1] * 0.05); }
};

function cameraInfo(text) { $('cam-info').textContent = text; $('cam-info').hidden = !text; }

function stopCamera() {
  camTry++; camWaiting = false;     // an answer to an older camera request no longer counts
  camera?.getTracks().forEach(t => t.stop());
  camera = null; $('cam').srcObject = null; $('cam-set').hidden = true;
}

async function startCamera() {
  $('cam-box').hidden = !canCamera;
  if (!canCamera || !$('cam-on').checked || camera) return;
  const mine = ++camTry;
  camWaiting = true;
  cameraInfo(t('js.camera_wait'));
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
  } catch (e) {
    if (mine !== camTry) return;
    camWaiting = false; $('cam-on').checked = false;
    return cameraInfo(t(e.name === 'NotFoundError' ? 'js.camera_none' : e.name === 'NotAllowedError' ? 'js.camera_denied' : 'js.camera_busy'));
  }
  if (mine !== camTry) return stream.getTracks().forEach(t => t.stop());   // switched off meanwhile, or already recording
  camera = stream; camWaiting = false;
  camera.getTracks()[0].onended = () => {
    if (mixer) { $('rec-cam').textContent = t('js.camera_lost_rec'); return; }
    stopCamera(); $('cam-on').checked = false;
    cameraInfo(t('js.camera_lost'));
  };
  cameraInfo('');
  $('cam').srcObject = camera; $('cam-set').hidden = false; placePreview(); followFace();
}
$('cam-on').onchange = () => { cameraInfo(''); manual = false; $('cam-on').checked ? startCamera() : stopCamera(); };

// Runs in a worker: Chrome slows the timers of a page in the background to one tick a second, but not here.
function mixerWorker() {
  let screen, cam, camAt = 0, fresh = false, sent = 0, locked = false;
  const read = async (stream, keep) => {
    const r = stream.getReader();
    for (;;) { const { value, done } = await r.read(); if (done) return keep(null); keep(value); }
  };
  const fatal = e => { setTimeout(() => { throw e; }); };
  onmessage = ({ data }) => {
    if (data === 'lock') { locked = true; return; }
    const { corner, size, margin, view } = data, writer = data.out.getWriter();
    const canvas = new OffscreenCanvas(2, 2), g = canvas.getContext('2d', { alpha: false });
    read(data.screen, f => { if (f) { screen?.close(); screen = f; fresh = true; } }).catch(fatal);
    read(data.camera, f => { cam?.close(); cam = f; camAt = performance.now(); fresh = true; }).catch(fatal);
    setInterval(() => {
      const now = performance.now();
      if (cam && now - camAt > 2000) { cam.close(); cam = null; fresh = true; }   // the camera stopped sending pictures
      if (!screen || writer.desiredSize <= 0 || (!fresh && now - sent < 1000)) return;
      const sw = screen.displayWidth, sh = screen.displayHeight;
      if (!locked && (canvas.width !== (sw & ~1) || canvas.height !== (sh & ~1))) { canvas.width = sw & ~1; canvas.height = sh & ~1; }
      const w = canvas.width, h = canvas.height, k = Math.min(w / sw, h / sh);
      if (Math.abs(sw * k - w) > 2 || Math.abs(sh * k - h) > 2) { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); }
      if (Math.abs(k - 1) < 0.002) g.drawImage(screen, 0, 0);
      else g.drawImage(screen, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
      if (cam) {
        const short = Math.min(w, h), d = short * size, m = short * margin;
        const x = corner[1] === 'l' ? m : w - m - d, y = corner[0] === 't' ? m : h - m - d;
        const cw = cam.displayWidth, ch = cam.displayHeight, c = Math.min(cw, ch) * view.s;
        g.save(); g.beginPath(); g.arc(x + d / 2, y + d / 2, d / 2, 0, 7); g.clip();
        g.drawImage(cam, view.cx * cw - c / 2, view.cy * ch - c / 2, c, c, x, y, d, d);
        g.restore();
      }
      // Without 'discard' Chrome on a computer without a graphics card stores a transparency layer as well.
      writer.write(new VideoFrame(canvas, { timestamp: now * 1000, alpha: 'discard' })).catch(() => {});
      if (!sent) postMessage('first');
      sent = now; fresh = false;
    }, 50);
  };
}

// Returns the screen's video track with the circle in it.
async function mix(screenTrack, cameraTrack) {
  const url = URL.createObjectURL(new Blob(['(' + mixerWorker + ')()'], { type: 'text/javascript' }));
  const worker = new Worker(url), track = new MediaStreamTrackGenerator({ kind: 'video' });
  mixer = { stop() { worker.terminate(); track.stop(); URL.revokeObjectURL(url); mixer = null; } };
  const failed = new Promise((_, rej) => { worker.onerror = rej; });
  const first = new Promise((res, rej) => { worker.onmessage = res; setTimeout(rej, 5000); });
  const msg = { screen: new MediaStreamTrackProcessor({ track: screenTrack, maxBufferSize: 2 }).readable,
    camera: new MediaStreamTrackProcessor({ track: cameraTrack, maxBufferSize: 2 }).readable,
    out: track.writable, corner: picked('corner'), size: +picked('size'), margin: MARGIN, view };
  worker.postMessage(msg, [msg.screen, msg.camera, msg.out]);
  await Promise.race([first, failed]);
  await Promise.race([new Promise(r => setTimeout(r, 300)), failed]);   // a shared tab still changes its size just after the start
  worker.postMessage('lock');
  worker.onerror = () => { stop(); fail(t('js.mix_failed')); };
  return track;
}

async function startMic() {
  fail(''); show('s-mic');
  $('b-mic').disabled = true;     // a double click would leave a second microphone on
  try {
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  } catch (e) {
    return fail(t(e.name === 'NotFoundError' ? 'js.mic_none' : e.name === 'NotAllowedError' ? 'js.mic_denied' : 'js.mic_busy'));
  } finally { $('b-mic').disabled = false; }
  mic.getAudioTracks()[0].onended = () => {
    if (recorder?.state !== 'recording') return;
    stop();
    fail(t('js.mic_lost_rec'));
  };
  ready();
  clearInterval(meterTimer); meterCtx?.close();
  try {
    meterCtx = new AudioContext();
    const an = meterCtx.createAnalyser();
    meterCtx.createMediaStreamSource(mic).connect(an);
    const buf = new Float32Array(an.fftSize);
    meterTimer = setInterval(() => {
      an.getFloatTimeDomainData(buf);
      if ($('s-ready').hidden && $('s-rec').hidden) return;
      level(Math.min(1, Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length) * 6));
    }, 100);
  } catch { /* recording works without the level too */ }
}
$('b-mic').onclick = startMic;

$('b-start').onclick = async () => {
  fail('');
  if (mic.getAudioTracks()[0].readyState !== 'live') {
    show('s-mic');
    return fail(t('js.mic_lost'));
  }
  if (camWaiting) return fail(t('js.camera_first'));
  $('b-start').disabled = true;   // a double click would start two recordings
  try {
    screenStream = await navigator.mediaDevices.getDisplayMedia({ video: { cursor: 'always', frameRate: { max: 20 } }, audio: false });
  } catch (e) {
    return fail(t('js.not_started'));
  } finally { $('b-start').disabled = false; }
  if (mic.getAudioTracks()[0].readyState !== 'live') {   // lost while choosing the window
    screenStream.getTracks().forEach(t => t.stop());
    show('s-mic');
    return fail(t('js.mic_lost'));
  }
  let videoTracks = screenStream.getVideoTracks();
  $('rec-cam').hidden = !camera;
  $('rec-cam').textContent = t('js.camera_on');
  if (camera) {
    $('b-start').disabled = $('cam-on').disabled = true;
    try { videoTracks = [await mix(videoTracks[0], camera.getVideoTracks()[0])]; }
    catch {                                         // better a recording without the camera than none
      mixer?.stop(); stopCamera();
      $('rec-cam').textContent = t('js.camera_failed');
    }
    $('b-start').disabled = $('cam-on').disabled = false;
    if (mic.getAudioTracks()[0].readyState !== 'live') {
      screenStream.getTracks().forEach(t => t.stop()); mixer?.stop();
      show('s-mic');
      return fail(t('js.mic_lost'));
    }
    if (screenStream.getVideoTracks()[0].readyState !== 'live') {
      mixer?.stop(); ready();
      return fail(t('js.share_ended'));
    }
  }
  const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4']
    .find(t => MediaRecorder.isTypeSupported(t));
  chunks = []; got = 0;
  // Stops a little before the limit: the last piece and the index for seeking still have to fit.
  const enough = maxBytes - Math.min(4e6, maxBytes / 4);
  try {
    recorder = new MediaRecorder(new MediaStream([...videoTracks, ...mic.getAudioTracks()]),
      { mimeType: mime, videoBitsPerSecond: 2500000 });
    recorder.ondataavailable = e => {
      if (e.data.size) chunks.push(e.data);
      got += e.data.size;
      if (got > enough && recorder.state === 'recording') { stop(); fail(t('js.limit')); }
    };
    recorder.onstop = finished;
    recorder.start(2000);
  } catch {
    screenStream.getTracks().forEach(t => t.stop());
    mixer?.stop();
    return fail(t('js.no_recorder'));
  }
  screenStream.getVideoTracks()[0].onended = stop;   // the browser's own "Stop sharing" button
  unsent = true;
  started = Date.now();
  const tick = () => {
    const s = Math.floor((Date.now() - started) / 1000);
    $('time').textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
    document.title = '● ' + $('time').textContent + ' ' + t('rec.now');
  };
  tick(); timer = setInterval(tick, 500);
  show('s-rec');
};

function stop() { if (recorder?.state !== 'inactive') recorder.stop(); }
$('b-stop').onclick = stop;

async function finished() {
  clearInterval(timer);
  document.title = TITLE;
  screenStream.getTracks().forEach(t => t.stop());
  mixer?.stop(); stopCamera();
  blob = new Blob(chunks, { type: recorder.mimeType.split(';')[0] });
  chunks = [];
  if (!blob.size) { unsent = false; ready(); return fail(t('js.empty')); }
  $('b-stop').disabled = true;
  try {
    const fixed = await withDuration(blob);
    if (fixed.size <= maxBytes) blob = fixed;
  } catch { /* the original recording stays, only without a length */ }
  $('b-stop').disabled = false;
  arrived = 0;
  uploadId = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
  if (previewUrl) URL.revokeObjectURL(previewUrl);
  previewUrl = URL.createObjectURL(blob);
  const v = $('preview');
  v.src = previewUrl;
  v.onloadedmetadata = () => findLength(v);
  $('b-save').hidden = true;
  show('s-review');
}

// The browser writes neither the length nor an index for seeking into a WebM file. This adds them: the length and
// a pointer at the start, the index at the end. Picture and sound do not change. Anything unexpected throws.
async function withDuration(blob) {
  if (!blob.type.includes('webm')) return blob;
  const WIN = 4 * 1024 * 1024;
  let buf = new Uint8Array(0), base = 0;
  const need = async (pos, n) => {   // makes sure bytes pos..pos+n are in memory
    if (pos + n > blob.size) throw new Error('truncated file');
    if (pos < base || pos + n > base + buf.length) {
      base = pos; buf = new Uint8Array(await blob.slice(pos, pos + Math.max(WIN, n)).arrayBuffer());
    }
    return pos - base;
  };
  const el = async pos => {          // element header: id, start of data, size (-1 = unknown)
    let o = await need(pos, Math.min(12, blob.size - pos));
    const il = Math.clz32(buf[o]) - 23, sl = Math.clz32(buf[o + il]) - 23;
    if (il > 4 || sl > 8) throw new Error('unknown element');
    let id = 0, size = buf[o + il] & (0xff >> sl), ones = size === (0xff >> sl);
    for (let i = 0; i < il; i++) id = id * 256 + buf[o + i];
    for (let i = 1; i < sl; i++) { const b = buf[o + il + i]; ones &&= b === 255; size = size * 256 + b; }
    return { id, data: pos + il + sl, size: ones ? -1 : size };
  };
  const num = async e => { const o = await need(e.data, e.size); let n = 0; for (let i = 0; i < e.size; i++) n = n * 256 + buf[o + i]; return n; };
  const bytes = (n, len) => { const a = []; for (let i = 0; i < len; i++) { a.unshift(n % 256); n = Math.floor(n / 256); } return a; };
  const elem = (id, data) => [...bytes(id, id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1), 0x08, ...bytes(data.length, 4), ...data];

  const head = await el(0), seg = await el(head.data + head.size), info = await el(seg.data);
  if (head.id !== 0x1A45DFA3 || seg.id !== 0x18538067 || seg.size !== -1 || info.id !== 0x1549A966) throw new Error('unknown structure');
  const infoData = [];
  for (let p = info.data; p < info.data + info.size;) {
    const e = await el(p), next = e.data + e.size, o = await need(p, next - p);
    if (e.id === 0x4489) return blob;                                 // has a length already
    if (e.id === 0x2AD7B1 && await num(e) !== 1000000) throw new Error('unexpected time unit');
    infoData.push(...buf.subarray(o, o + next - p)); p = next;
  }
  const tracks = await el(info.data + info.size), rest = info.data + info.size;
  if (tracks.id !== 0x1654AE6B) throw new Error('unknown structure');
  let video = 0;
  for (let p = tracks.data; p < tracks.data + tracks.size;) {
    const t = await el(p); let no = 0, type = 0;
    for (let q = t.data; q < t.data + t.size;) { const e = await el(q); if (e.id === 0xD7) no = await num(e); if (e.id === 0x83) type = await num(e); q = e.data + e.size; }
    if (type === 1) video = no;
    p = t.data + t.size;
  }
  let last = 0, cluster = 0, time = 0; const keys = [];
  for (let p = tracks.data + tracks.size; p < blob.size;) {
    const e = await el(p);
    if (e.id === 0x1F43B675) { cluster = p; p = e.data; if (p > blob.size) throw new Error('truncated file'); continue; }   // step inside
    if (!cluster || e.size < 0) throw new Error('unknown structure');
    if (e.id === 0xE7) time = await num(e);
    else if (e.id === 0xA3) {
      const o = await need(e.data, 4), t = time + ((buf[o + 1] << 24 >> 16) | buf[o + 2]);
      last = Math.max(last, t);
      if ((buf[o] & 0x7f) === video && buf[o + 3] & 0x80) keys.push([t, cluster]);
    } else if (e.id !== 0xAB && e.id !== 0xA7 && e.id !== 0xEC) throw new Error('unknown element');
    p = e.data + e.size;
    if (p > blob.size) throw new Error('truncated file');
  }
  if (!keys.length) throw new Error('no key frame');
  const dur = new Uint8Array(8); new DataView(dur.buffer).setFloat64(0, last + 60);   // + the last sound block
  const newInfo = elem(0x1549A966, [...infoData, ...elem(0x4489, [...dur])]);
  const seek = pos => elem(0x114D9B74, elem(0x4DBB, [...elem(0x53AB, bytes(0x1C53BB6B, 4)), ...elem(0x53AC, bytes(pos, 8))]));
  const shift = seek(0).length + newInfo.length - (rest - seg.data);  // how far the picture data moves
  const cues = [];
  for (const [t, c] of keys) for (const b of elem(0xBB, [...elem(0xB3, bytes(t, 6)), ...elem(0xB7, [...elem(0xF7, [video]), ...elem(0xF1, bytes(c + shift - seg.data, 8))])])) cues.push(b);
  return new Blob([blob.slice(0, seg.data), new Uint8Array(seek(blob.size + shift - seg.data)), new Uint8Array(newInfo),
    blob.slice(rest), new Uint8Array(elem(0x1C53BB6B, cues))], { type: blob.type });
}

async function post(url, body, type) {
  for (let attempt = 0; ; attempt++) {
    let status = 0;
    try {
      const r = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': type } });
      status = r.status;
      const data = r.ok ? await r.json() : {};
      if (data.ok === true) return data;
    } catch { /* connection lost or a strange answer, try again */ }
    if ((status >= 400 && status < 500) || attempt >= 6) throw status;
    await new Promise(res => setTimeout(res, Math.min(15000, 1000 * 2 ** attempt)));
  }
}

$('b-send').onclick = async () => {
  if (blob.size > maxBytes) {
    $('b-save').hidden = false;
    return fail(t('js.too_long'));
  }
  fail(''); $('preview').pause(); $('progress').value = arrived / blob.size * 100; show('s-send');
  try {
    // arrayBuffer: Chrome copies a sent Blob into limited memory and a long recording would fail.
    while (arrived < blob.size) {     // after a failure Send goes on from here
      const end = Math.min(blob.size, arrived + CHUNK);
      await post(api('chunk', { id: uploadId, offset: arrived }), await blob.slice(arrived, end).arrayBuffer(), 'application/octet-stream');
      arrived = end;
      $('progress').value = arrived / blob.size * 100;
    }
    const { play } = await post(api('finish', { id: uploadId }),
      JSON.stringify({ size: blob.size, note: $('note').value }), 'application/json');
    unsent = false; $('note').value = '';
    mic.getTracks().forEach(t => t.stop());
    $('copied').textContent = '';
    $('link').value = $('open').href = location.href.split(/[?#]/)[0] + '?v=' + play;
    show('s-done'); $('done-heading').focus();
  } catch (status) {
    if (status >= 400 && status < 500) arrived = 0;    // the server does not have what we think, start over next time
    $('b-save').hidden = false; show('s-review');
    fail(t(status === 413 ? 'js.no_room' : status === 403 ? 'js.link_gone' : 'js.send_failed'));
  }
};
$('b-copy').onclick = async () => {
  const ok = await copyText($('link').value);
  $('link').select();
  $('copied').textContent = t(ok ? 'js.copied' : 'js.copy_help');
};
$('b-copy-page').onclick = async () => { $('page-copied').textContent = await copyText(location.href) ? t('js.copied') : location.href; };
$('link').onfocus = () => $('link').select();
$('b-save').onclick = () => {
  const a = document.createElement('a');
  a.href = previewUrl; a.download = 'recording.' + (blob.type.includes('mp4') ? 'mp4' : 'webm'); a.click();
};
$('b-again').onclick = () => { if (confirm(t('js.discard'))) { unsent = false; $('note').value = ''; fail(''); ready(); } };
$('b-more').onclick = startMic;
init();
