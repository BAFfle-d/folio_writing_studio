import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const outputDir = path.join(root, 'build', 'icons');
const publicDir = path.join(root, 'public');
mkdirSync(outputDir, { recursive: true });
mkdirSync(publicDir, { recursive: true });

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const name = Buffer.from(type, 'ascii');
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([length, name, data, checksum]);
}
function encodePng(size, pixels) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const rows = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size * 4 + 1);
    rows[row] = 0;
    pixels.copy(rows, row + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
function insideRoundedRect(x, y, left, top, right, bottom, radius) {
  if (x < left || x > right || y < top || y > bottom) return false;
  const cx = Math.max(left + radius, Math.min(x, right - radius));
  const cy = Math.max(top + radius, Math.min(y, bottom - radius));
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}
function insidePolygon(x, y, points) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i];
    const [xj, yj] = points[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
function lineDistance(x, y, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy));
}
function renderIcon(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const samples = size <= 64 ? 4 : 2;
  const leftPage = [[0.19, 0.27], [0.46, 0.33], [0.46, 0.76], [0.19, 0.67]];
  const rightPage = [[0.54, 0.33], [0.81, 0.27], [0.81, 0.67], [0.54, 0.76]];
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const x = (px + (sx + 0.5) / samples) / size;
          const y = (py + (sy + 0.5) / samples) / size;
          let color = [0, 0, 0, 0];
          if (insideRoundedRect(x, y, 0.035, 0.035, 0.965, 0.965, 0.19)) color = [32, 25, 22, 255];
          if (insideRoundedRect(x, y, 0.075, 0.075, 0.925, 0.925, 0.15) && !insideRoundedRect(x, y, 0.09, 0.09, 0.91, 0.91, 0.135)) color = [105, 83, 59, 255];
          if (insidePolygon(x, y, leftPage) || insidePolygon(x, y, rightPage)) color = [247, 239, 222, 255];
          if (lineDistance(x, y, 0.5, 0.33, 0.5, 0.77) < 0.018) color = [188, 139, 73, 255];
          for (const offset of [0, 0.07, 0.14]) {
            if (lineDistance(x, y, 0.26, 0.42 + offset, 0.4, 0.46 + offset) < 0.008) color = [116, 100, 80, 255];
            if (lineDistance(x, y, 0.6, 0.46 + offset, 0.74, 0.42 + offset) < 0.008) color = [116, 100, 80, 255];
          }
          r += color[0]; g += color[1]; b += color[2]; a += color[3];
        }
      }
      const count = samples * samples;
      const index = (py * size + px) * 4;
      pixels[index] = Math.round(r / count);
      pixels[index + 1] = Math.round(g / count);
      pixels[index + 2] = Math.round(b / count);
      pixels[index + 3] = Math.round(a / count);
    }
  }
  return encodePng(size, pixels);
}

const sizes = [16, 24, 32, 48, 64, 128, 256, 512];
const icons = new Map();
for (const size of sizes) {
  const png = renderIcon(size);
  icons.set(size, png);
  writeFileSync(path.join(outputDir, `${size}x${size}.png`), png);
}
writeFileSync(path.join(outputDir, 'icon.png'), icons.get(512));
writeFileSync(path.join(publicDir, 'icon.png'), icons.get(512));

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0);
header.writeUInt16LE(1, 2);
header.writeUInt16LE(icoSizes.length, 4);
const entries = [];
let offset = 6 + icoSizes.length * 16;
for (const size of icoSizes) {
  const png = icons.get(size);
  const entry = Buffer.alloc(16);
  entry[0] = size === 256 ? 0 : size;
  entry[1] = size === 256 ? 0 : size;
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(png.length, 8);
  entry.writeUInt32LE(offset, 12);
  entries.push(entry);
  offset += png.length;
}
writeFileSync(path.join(root, 'build', 'icon.ico'), Buffer.concat([header, ...entries, ...icoSizes.map((size) => icons.get(size))]));
console.log(`Generated Folio Studio icons in ${outputDir}`);
