// node run.mjs [scenario or scenario:server ...]   Everything runs in throwaway containers; needs Docker, Chrome, PHP, ffmpeg.
import * as scenarios from './scenarios.mjs';
import { ROOT, cleanUp, sh } from './lib.mjs';

const wanted = process.argv.slice(2), jobs = scenarios.PLAN.filter(([n, k]) => !wanted.length || wanted.includes(n) || wanted.includes(`${n}:${k}`));
sh('php', [ROOT + '/tools/build.php']);
if (jobs.some(([n, k]) => k === 'image' || n === 'image' || n === 'settings')) sh('docker', ['build', '-q', '-f', ROOT + '/docker/Dockerfile', '-t', 'csr-test', ROOT]);
let bad = 0; process.on("SIGTERM", () => cleanUp().then(() => process.exit(1))); const queue = [...jobs];
const worker = async () => {
  for (let job; (job = queue.shift());) {
    const [name, kind] = job, label = kind ? `${name}:${kind}` : name, from = Date.now();
    try { const r = await Promise.race([scenarios[name](kind), new Promise((_, no) => setTimeout(() => no(new Error('took longer than 100 s')), 100000).unref())]); console.log(`ok    ${label} (${Math.round((Date.now() - from) / 1000)} s): ${r}`); }
    catch (e) { bad++; console.log(`FAIL  ${label}: ${e.message.split('\n').slice(0, 3).join(' ').slice(0, 600)}\n      ${e.stack.match(/scenarios\.mjs:\d+/)?.[0] || ''}`); }
  }
};
await Promise.all(Array.from({ length: Number(process.env.WORKERS || 4) }, worker));
await cleanUp();
console.log(bad ? `${bad} of ${jobs.length} failed` : `all ${jobs.length} passed`);
process.exit(bad ? 1 : 0);
