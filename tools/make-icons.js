// Draws the app icons (public/icon-*.png, apple-touch-icon.png, badge.png) from the pixel cat in public/cats.js.
// Run after changing the cats:  node tools/make-icons.js
const fs = require("fs");
const path = require("path");
const vm = require("vm");
const zlib = require("zlib");

const PUB = path.join(__dirname, "..", "public");
const sandbox = {};
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(PUB, "cats.js"), "utf8") + ";this.CATS = { LOOKS, withPen, drawCat };", sandbox);
const { LOOKS, withPen, drawCat } = sandbox.CATS;

const rgb = (hex) => {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h, 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
};
function image(w, h) {
  const px = Buffer.alloc(w * h * 4);
  const set = (x, y, [r, g, b], a = 255) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4; px[i] = r; px[i + 1] = g; px[i + 2] = b; px[i + 3] = a;
  };
  const ctx = {
    fillStyle: "#000", save() {}, restore() {}, setTransform() {},
    fillRect(x, y, ww, hh) { const c = rgb(this.fillStyle); for (let j = y; j < y + hh; j++) for (let i = x; i < x + ww; i++) set(i, j, c); },
  };
  return { w, h, px, set, ctx };
}
// anti-aliased disc / rounded square backgrounds
function fillShape(img, color, inside) {
  const c = rgb(color);
  for (let y = 0; y < img.h; y++) for (let x = 0; x < img.w; x++) {
    let cover = 0;
    for (const [dx, dy] of [[.25, .25], [.75, .25], [.25, .75], [.75, .75]]) if (inside(x + dx, y + dy)) cover++;
    if (cover) {
      const i = (y * img.w + x) * 4, a = cover / 4, old = img.px[i + 3] / 255;
      for (let k = 0; k < 3; k++) img.px[i + k] = Math.round(c[k] * a + img.px[i + k] * (1 - a));
      img.px[i + 3] = Math.round(255 * (a + old * (1 - a)));
    }
  }
}
const roundRect = (w, r) => (x, y) => {
  const cx = Math.min(Math.max(x, r), w - r), cy = Math.min(Math.max(y, r), w - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
};
const disc = (cx, cy, r) => (x, y) => (x - cx) ** 2 + (y - cy) ** 2 <= r * r;

// the cat is ~40 x 32 cat-pixels, centred about 2.5 px above its origin
const cat = (img, s, look = "orange") => withPen(img.ctx, Math.round(img.w / 2), Math.round(img.h / 2 + 2.5 * s), s, () => drawCat(LOOKS[look], 0, 0, "work"));

function png(img) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type), data]);
    const c = Buffer.alloc(4); c.writeUInt32BE(crc(td));
    return Buffer.concat([len, td, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(img.w, 0); ihdr.writeUInt32BE(img.h, 4); ihdr[8] = 8; ihdr[9] = 6;
  const raw = Buffer.alloc((img.w * 4 + 1) * img.h);
  for (let y = 0; y < img.h; y++) img.px.copy(raw, y * (img.w * 4 + 1) + 1, y * img.w * 4, (y + 1) * img.w * 4);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const BG = "#2a1d2e", PINK = "#f3b6c8";
function appIcon(size, { rounded, catScale }) {
  const img = image(size, size);
  fillShape(img, BG, rounded ? roundRect(size, size * 0.22) : () => true);
  fillShape(img, PINK, disc(size / 2, size / 2, size * 0.36));
  cat(img, catScale);
  return img;
}
const out = {
  "icon-192.png": appIcon(192, { rounded: true, catScale: 3 }),
  "icon-512.png": appIcon(512, { rounded: true, catScale: 8 }),
  "icon-maskable.png": appIcon(512, { rounded: false, catScale: 7 }),   // Android crops this to its own shape
  "apple-touch-icon.png": appIcon(180, { rounded: false, catScale: 3 }), // iOS rounds the corners itself
};
// notification badge for the Android status bar: white silhouette on transparent
const badge = image(96, 96);
cat(badge, 2);
for (let i = 0; i < badge.px.length; i += 4) if (badge.px[i + 3]) badge.px.fill(255, i, i + 4);
out["badge.png"] = badge;

for (const [file, img] of Object.entries(out)) fs.writeFileSync(path.join(PUB, file), png(img));
console.log("wrote " + Object.keys(out).join(", "));
