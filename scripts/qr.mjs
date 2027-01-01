// Draws the QR code for the download link in updates.json. `npm run apk` runs this before every build.
// assets/qr.png goes into the app (Share this app), builds/qr.png has a white border for showing or printing.
// The link has no version in it, so a QR that was printed or sent once stays good for every later version.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';
import { toQR } from 'toqr';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { online, onlineFile } = JSON.parse(readFileSync(join(root, 'updates.json'), 'utf8'));
const link = `${online}/${onlineFile}`;
const squares = toQR(link); // 1 is black, row after row
const across = Math.sqrt(squares.length);

/** A black and white PNG. `border` is counted in squares; phones need 4 of them around a QR. */
function png(border, dot = 20) {
  const size = (across + border * 2) * dot;
  const rows = Buffer.alloc((size + 1) * size, 255);
  for (let y = 0; y < size; y++) {
    rows[y * (size + 1)] = 0; // every row starts with the filter it uses: none
    for (let x = 0; x < size; x++) {
      const [col, row] = [Math.floor(x / dot) - border, Math.floor(y / dot) - border];
      if (col >= 0 && row >= 0 && col < across && row < across && squares[row * across + col]) rows[y * (size + 1) + 1 + x] = 0;
    }
  }
  const part = (name, data) => {
    const body = Buffer.concat([Buffer.from(name), data]), ends = Buffer.alloc(8);
    ends.writeUInt32BE(data.length, 0);
    ends.writeUInt32BE(crc32(body), 4);
    return Buffer.concat([ends.subarray(0, 4), body, ends.subarray(4)]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head[8] = 8; // bits for each dot, all in grey
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), part('IHDR', head), part('IDAT', deflateSync(rows, { level: 9 })), part('IEND', Buffer.alloc(0))]);
}

mkdirSync(join(root, 'builds'), { recursive: true });
writeFileSync(join(root, 'assets', 'qr.png'), png(0));
writeFileSync(join(root, 'builds', 'qr.png'), png(4));
console.log(`The QR opens ${link}`);
