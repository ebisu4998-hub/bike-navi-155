import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type, data) {
  const typeBuf = Buffer.from(type);
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const png = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return png;
}

function setPixel(rgba, size, x, y, color) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const i = (y * size + x) * 4;
  rgba[i] = color[0];
  rgba[i + 1] = color[1];
  rgba[i + 2] = color[2];
  rgba[i + 3] = color[3];
}

function fillRect(rgba, size, x0, y0, x1, y1, color) {
  const xa = Math.max(0, Math.floor(Math.min(x0, x1)));
  const ya = Math.max(0, Math.floor(Math.min(y0, y1)));
  const xb = Math.min(size - 1, Math.ceil(Math.max(x0, x1)));
  const yb = Math.min(size - 1, Math.ceil(Math.max(y0, y1)));
  for (let y = ya; y <= yb; y++) {
    for (let x = xa; x <= xb; x++) setPixel(rgba, size, x, y, color);
  }
}

function fillCircle(rgba, size, cx, cy, r, color) {
  const r2 = r * r;
  const x0 = Math.floor(cx - r);
  const y0 = Math.floor(cy - r);
  const x1 = Math.ceil(cx + r);
  const y1 = Math.ceil(cy + r);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      if (dx * dx + dy * dy <= r2) setPixel(rgba, size, x, y, color);
    }
  }
}

function fillRing(rgba, size, cx, cy, rOuter, rInner, color) {
  const o2 = rOuter * rOuter;
  const i2 = rInner * rInner;
  const x0 = Math.floor(cx - rOuter);
  const y0 = Math.floor(cy - rOuter);
  const x1 = Math.ceil(cx + rOuter);
  const y1 = Math.ceil(cy + rOuter);
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x + 0.5 - cx;
      const dy = y + 0.5 - cy;
      const d = dx * dx + dy * dy;
      if (d <= o2 && d >= i2) setPixel(rgba, size, x, y, color);
    }
  }
}

function fillPoly(rgba, size, points, color) {
  const ys = points.map((p) => p[1]);
  const minY = Math.max(0, Math.floor(Math.min(...ys)));
  const maxY = Math.min(size - 1, Math.ceil(Math.max(...ys)));
  for (let y = minY; y <= maxY; y++) {
    const scan = y + 0.5;
    const xs = [];
    for (let i = 0; i < points.length; i++) {
      const [xA, yA] = points[i];
      const [xB, yB] = points[(i + 1) % points.length];
      if ((yA <= scan && yB > scan) || (yB <= scan && yA > scan)) {
        xs.push(xA + ((scan - yA) * (xB - xA)) / (yB - yA));
      }
    }
    xs.sort((a, b) => a - b);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const xStart = Math.max(0, Math.ceil(xs[i]));
      const xEnd = Math.min(size - 1, Math.floor(xs[i + 1]));
      for (let x = xStart; x <= xEnd; x++) setPixel(rgba, size, x, y, color);
    }
  }
}

function drawIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const bg = [11, 28, 46, 255];
  const ring = [255, 196, 0, 255];
  const road = [255, 230, 80, 255];
  const body = [245, 248, 252, 255];
  const accent = [255, 92, 48, 255];
  const tire = [18, 22, 28, 255];
  const pin = [255, 59, 48, 255];

  fillRect(rgba, size, 0, 0, size, size, bg);
  fillRing(rgba, size, size * 0.5, size * 0.5, size * 0.46, size * 0.40, ring);

  const s = size / 512;
  fillPoly(
    rgba,
    size,
    [
      [70 * s, 360 * s],
      [250 * s, 300 * s],
      [430 * s, 250 * s],
      [450 * s, 278 * s],
      [270 * s, 332 * s],
      [90 * s, 392 * s],
    ],
    road,
  );

  fillCircle(rgba, size, 168 * s, 338 * s, 52 * s, tire);
  fillCircle(rgba, size, 168 * s, 338 * s, 28 * s, body);
  fillCircle(rgba, size, 352 * s, 338 * s, 52 * s, tire);
  fillCircle(rgba, size, 352 * s, 338 * s, 28 * s, body);

  fillPoly(
    rgba,
    size,
    [
      [150 * s, 300 * s],
      [210 * s, 248 * s],
      [318 * s, 236 * s],
      [360 * s, 268 * s],
      [338 * s, 304 * s],
      [188 * s, 318 * s],
    ],
    body,
  );
  fillPoly(
    rgba,
    size,
    [
      [214 * s, 248 * s],
      [248 * s, 188 * s],
      [292 * s, 188 * s],
      [318 * s, 236 * s],
    ],
    accent,
  );
  fillRect(rgba, size, 286 * s, 176 * s, 338 * s, 196 * s, body);
  fillCircle(rgba, size, 248 * s, 176 * s, 16 * s, accent);

  fillCircle(rgba, size, 392 * s, 148 * s, 34 * s, pin);
  fillPoly(
    rgba,
    size,
    [
      [366 * s, 164 * s],
      [418 * s, 164 * s],
      [392 * s, 214 * s],
    ],
    pin,
  );
  fillCircle(rgba, size, 392 * s, 148 * s, 12 * s, body);

  return encodePng(size, size, rgba);
}

const publicIcons = join(root, "public", "icons");
mkdirSync(publicIcons, { recursive: true });
for (const size of [192, 512]) {
  const png = drawIcon(size);
  writeFileSync(join(publicIcons, `icon-${size}.png`), png);
  writeFileSync(join(root, "public", `icon-${size}.png`), png);
}
console.log("wrote icon-192.png and icon-512.png");
