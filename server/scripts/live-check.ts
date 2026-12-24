/**
 * Runs the brief's realtime check against any running server:
 *   npm run check:live -- https://your-server 50 30
 * 50 clients watch for 30 seconds, then one reconnects and asks for what it missed.
 */
import WebSocket from 'ws';

const [target = 'http://localhost:4000', count = '50', seconds = '30'] = process.argv.slice(2);
const wsUrl = `${target.replace(/^http/, 'ws').replace(/\/$/, '')}/ws?matchId=demo`;
const seen = Array.from({ length: Number(count) }, () => new Map<number, number>());
const delays: number[] = [];

const sockets = await Promise.all(seen.map((balls) => new Promise<WebSocket>((resolve, reject) => {
  const ws = new WebSocket(wsUrl);
  ws.on('error', reject);
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.type === 'ready') resolve(ws);
    if (m.type === 'ball') { balls.set(m.seq, Date.now()); delays.push(Date.now() - Date.parse(m.ts)); }
  });
})));
// Balls that landed while clients were still joining were never due to all of them, so counting starts after.
const joined = Math.max(0, ...seen.flatMap((b) => [...b.keys()])) || (await fetch(`${target.replace(/\/$/, '')}/api/matches/demo`).then((r) => r.json())).match.lastSeq;
const dropped = sockets[0];
setTimeout(() => dropped.close(), (Number(seconds) * 1000) / 3);
await new Promise((r) => setTimeout(r, Number(seconds) * 1000));

const others = seen.slice(1);
const seqs = [...new Set(others.flatMap((b) => [...b.keys()]))].filter((s) => s > joined + 1).sort((a, b) => a - b).slice(0, -1);
const missing = seqs.reduce((n, s) => n + others.filter((b) => !b.has(s)).length, 0);
const spread = Math.max(...seqs.map((s) => { const t = others.map((b) => b.get(s)!); return Math.max(...t) - Math.min(...t); }));
const times = seqs.map((s) => Math.min(...others.map((b) => b.get(s)!)));
const gap = Math.max(...times.slice(1).map((t, k) => t - times[k]));

const last = Math.max(joined, ...seen[0].keys());
const replayed = await new Promise<number[]>((resolve, reject) => {
  const got: number[] = [];
  const ws = new WebSocket(`${wsUrl}&since=${last}`);
  ws.on('error', reject);
  ws.on('message', (d) => {
    const m = JSON.parse(String(d));
    if (m.type === 'ball') got.push(m.seq);
    if (m.type === 'ready') { ws.close(); resolve(got); }
  });
});
sockets.forEach((s) => s.close());

const inOrder = replayed.every((s, k) => s === last + 1 + k) && replayed.length > 0;
delays.sort((a, b) => a - b);
console.log(`Clients: ${count}. Balls watched: ${seqs.length}. Missing deliveries: ${missing}.`);
console.log(`Ball stored to received: median ${delays[delays.length >> 1]} ms, slowest ${delays.at(-1)} ms (needs both clocks in sync).`);
console.log(`First to last client: ${spread} ms at worst. Longest wait between balls: ${gap} ms.`);
console.log(`Reconnect replay: ${replayed.length} missed balls, ${inOrder ? 'in order with no gap' : 'NOT IN ORDER'}.`);
const pass = missing === 0 && spread < 1000 && gap <= 3000 && inOrder;
console.log(pass ? 'PASS' : 'FAIL');
process.exit(pass ? 0 : 1);
