// npm run updates: while this runs, Check for Updates in the app can get the newest build from this laptop.
// The phone has to be on the same Wi-Fi. It only gives out builds/latest.json and the app file named in it.
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { hostname, networkInterfaces } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { laptop, port } = JSON.parse(readFileSync(join(root, 'updates.json'), 'utf8'));
const latest = () => JSON.parse(readFileSync(join(root, 'builds', 'latest.json'), 'utf8'));
const time = () => new Date().toLocaleTimeString();

if (!existsSync(join(root, 'builds', 'latest.json'))) {
  console.error('There is no build yet. Run "npm run apk" first.');
  process.exit(1);
}

const server = createServer((req, res) => {
  const { version, file } = latest(); // read again each time, so a new build is seen without a restart
  const asked = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname.slice(1));
  if (req.method !== 'GET' || (asked !== 'latest.json' && asked !== file)) return void res.writeHead(404).end();
  const path = join(root, 'builds', asked);
  if (!existsSync(path)) return void res.writeHead(404).end();
  console.log(asked === file ? `${time()}  a phone is downloading ${version}` : `${time()}  a phone checked for updates`);
  res.writeHead(200, {
    'Content-Type': asked === file ? 'application/vnd.android.package-archive' : 'application/json',
    'Content-Length': statSync(path).size,
    'Cache-Control': 'no-store',
  });
  createReadStream(path).pipe(res);
});

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? 'It is already running in another window.' : e.message);
  process.exit(1);
});
// BBUDGETS_HOST=127.0.0.1 keeps it on this laptop only, for testing.
server.listen(port, process.env.BBUDGETS_HOST ?? '0.0.0.0', () => {
  const mine = Object.values(networkInterfaces()).flat().filter((n) => n?.family === 'IPv4' && !n.internal).map((n) => n.address);
  console.log(`Version ${latest().version} is ready for phones on the same Wi-Fi. Keep this window open, Ctrl+C stops it.`);
  console.log('If Windows asks, allow it on both private and public networks.');
  if (!laptop.some((host) => mine.includes(host)))
    console.log(`\nThis laptop's address changed: it is ${mine.join(' or ')} now, but the app looks at ${laptop[0]} and ${hostname()}.local.\nIf phones can't find it, put the new address in updates.json and make a new build.`);
});
