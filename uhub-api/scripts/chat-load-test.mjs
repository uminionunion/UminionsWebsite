// README 22.083 / 32.18 (Salem): the "big night" load test for the chat rooms. PREVIEW ONLY: it refuses any address that is not this
// computer (localhost / 127.0.0.1 / ::1), so it can never be pointed at uminion.com by mistake.
//
//   node scripts/chat-load-test.mjs                      1,000 guests, http://localhost:4002, 2 minutes, chatroom 1 of all 30 pages
//   node scripts/chat-load-test.mjs --url http://localhost:4001 --connections 500 --seconds 60 --send 0.2
//
// What it does: opens N Socket.IO connections (as logged-out guests, so no accounts are needed), spreads them over the 30 pages'
// chatroom 1, joins, and measures how long each room took to show its first messages. With --send > 0, that share of connections sends
// ONE message each (guests may send one every 5 minutes, so this also checks slow mode under load). It prints: connected, failed,
// first-messages time (median, 95th, worst), messages delivered, and the server's own Traffic → Chat numbers stay counts only.
// Afterwards: the preview database holds the test's guest messages for today; they move into the archive at midnight like any others,
// or delete them by hand in the preview's uhub-sqlite-web (rows whose content starts with "load test").
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const args = Object.fromEntries(process.argv.slice(2).reduce((list, a, i, all) => (a.startsWith('--') ? [...list, [a.slice(2), all[i + 1]]] : list), []));
const url = args.url || 'http://localhost:4002';
const connections = Math.min(5000, Math.max(1, Number(args.connections) || 1000));
const seconds = Math.min(1800, Math.max(10, Number(args.seconds) || 120));
const sendShare = Math.min(1, Math.max(0, Number(args.send ?? 0.1)));

const host = new URL(url).hostname;
if (!['localhost', '127.0.0.1', '::1', '[::1]'].includes(host)) {
  console.error(`Refused: ${host} is not this computer. This load test runs against the local preview only.`);
  process.exit(2);
}

const here = path.dirname(fileURLToPath(import.meta.url));
let io;
for (const base of [path.join(here, '..'), path.join(here, '..', '..', 'includes', 'uhub')]) {
  try { io = createRequire(path.join(base, 'package.json'))('socket.io-client').io; break; } catch { /* next */ }
}
if (!io) { console.error('socket.io-client was not found (run npm ci in includes/uhub first).'); process.exit(2); }

// The rooms are named by the 30 page names; the API checks the exact names, so the test reads them from the API's own built list.
const pageNames = (await import(pathToFileURL(path.join(here, '..', 'dist', 'server', 'chat-rooms.js')).href).catch(() => null))?.CHAT_PAGE_NAMES;
if (!pageNames) { console.error('Build the API first (npm run build in uhub-api): the test reads the room names from dist/server/chat-rooms.js.'); process.exit(2); }
const rooms = pageNames.map(name => `${name}-chatroom-1`); // the names already start with SisterUnion0NN

const times = [];
let connected = 0, failed = 0, delivered = 0, sent = 0, refused = 0;
const sockets = [];
const started = Date.now();
console.log(`Opening ${connections} connections to ${url} over ${rooms.length} rooms for ${seconds} s (send share ${sendShare}) …`);
for (let i = 0; i < connections; i++) {
  const room = rooms[i % rooms.length];
  const socket = io(url, { transports: ['websocket'], reconnection: false, timeout: 20_000, forceNew: true });
  sockets.push(socket);
  let joinAt = 0;
  socket.on('connect', () => { connected += 1; joinAt = Date.now(); socket.emit('joinRoom', room); });
  socket.on('connect_error', () => { failed += 1; });
  socket.on('loadMessages', () => {
    if (joinAt) times.push(Date.now() - joinAt);
    joinAt = 0;
    if (Math.random() < sendShare) {
      setTimeout(() => { sent += 1; socket.emit('sendMessage', { room, content: `load test ${i}`, isAnonymous: true }); }, Math.random() * (seconds * 500));
    }
  });
  socket.on('receiveMessage', () => { delivered += 1; });
  socket.on('error', () => { refused += 1; });
  if (i % 50 === 49) await new Promise(r => setTimeout(r, 100)); // open them over a few seconds, like a real busy night
}
await new Promise(r => setTimeout(r, seconds * 1000));
for (const s of sockets) s.close();
times.sort((a, b) => a - b);
const pick = p => (times.length ? times[Math.min(times.length - 1, Math.floor(times.length * p))] : null);
console.log(JSON.stringify({
  url, connections, connected, failed, seconds: Math.round((Date.now() - started) / 1000),
  firstMessagesMs: { median: pick(0.5), p95: pick(0.95), worst: times.length ? times[times.length - 1] : null, measured: times.length },
  messagesSent: sent, messagesDelivered: delivered, refusalsOrErrors: refused,
}, null, 2));
process.exit(0);
