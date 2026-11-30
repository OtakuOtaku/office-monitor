// Pixel-art cats shared by the room (index.html) and the admin page.
// Cats are drawn on device pixels with PEN (origin + pixel size) so they stay crisp at any zoom.

// every cat look a person can have (server.js CAT_LOOKS lists the same keys)
const LOOKS = {
  orange:   { name:"ส้มลายเสือ",  fur:"#f7a84c", line:"#b85c1c", ear:"#f4a99e", eye:"#161616", muzzle:"#fff3e0", stripes:"#e0741c", blush:"#f58b6f", happy:true },
  tuxedo:   { name:"ดำ-ขาว",     fur:"#3d4047", line:"#16171b", ear:"#f0953a", eye:"#5cbf52", blaze:"#ffffff", fluffy:true, whisk:"#e9e9e9" },
  white:    { name:"ขาวขนฟู",    fur:"#fbf6f7", line:"#cdb6be", ear:"#f5a3bb", eye:"#8a5566", blush:"#f7b3c6", fluffy:true, lashes:true, collar:"#ef8fae" },
  grey:     { name:"เทาหน้าบึ้ง",  fur:"#8f9299", line:"#4b4e55", ear:"#c49a9a", eye:"#a9cde8", muzzle:"#dcd8d3", stripes:"#6a6d74", grumpy:true, whisk:"#d4d4d4" },
  cream:    { name:"ครีม",       fur:"#f3e3c8", line:"#a88a5c", ear:"#f2b3a8", eye:"#3b6fb6", muzzle:"#fffaf0", blush:"#f5b5a0" },
  brown:    { name:"น้ำตาลลาย",   fur:"#a8784f", line:"#5a3a22", ear:"#e8a99a", eye:"#8fbf4a", muzzle:"#e9d6c0", stripes:"#7a5233" },
  bluegrey: { name:"เทาฟ้า",     fur:"#b7c3d6", line:"#5d6b82", ear:"#e8b0bf", eye:"#e0a92e", fluffy:true, whisk:"#ffffff" },
  black:    { name:"ดำ",         fur:"#2b2b30", line:"#0e0e10", ear:"#c77a8a", eye:"#f0c63a", whisk:"#cfcfcf" },
  lilac:    { name:"ม่วงอ่อน",    fur:"#d9c9e8", line:"#8a73a6", ear:"#f2b0c8", eye:"#7a4fb0", blush:"#f0a8c8", fluffy:true },
};
const lookKeyOf = (user) => (user && LOOKS[user.cat] ? user.cat : "cream");
const lookOf = (user) => LOOKS[lookKeyOf(user)];

let PEN = { ctx: null, ox: 0, oy: 0, s: 1 };
const P = (x, y, w, h, c) => {
  const { ctx, ox, oy, s } = PEN;
  const x0 = Math.round(ox + x * s), y0 = Math.round(oy + y * s);
  const x1 = Math.round(ox + (x + w) * s), y1 = Math.round(oy + (y + h) * s);
  ctx.fillStyle = c; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
};
function ell(cx, cy, rx, ry, c) {
  for (let dy = -ry; dy <= ry; dy++) {
    const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (dy / (ry + 0.5)) ** 2)));
    P(cx - hw, cy + dy, hw * 2 + 1, 1, c);
  }
}
function ear(tipX, tipY, l, r, baseY, c) {
  for (let y = tipY; y <= baseY; y++) {
    const t = (y - tipY) / (baseY - tipY);
    const p = tipX + (l - tipX) * t, q = tipX + (r - tipX) * t;
    const a = Math.min(p, q), b = Math.max(p, q);
    P(a, y, Math.max(1, Math.round(b - a) + 1), 1, c);
  }
}
// draw with origin (ox, oy) in device pixels and s device pixels per cat pixel
function withPen(ctx, ox, oy, s, fn) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0);
  const prev = PEN; PEN = { ctx, ox, oy, s }; fn(); PEN = prev;
  ctx.restore();
}

// c: a LOOKS entry. mood: "work" | "sleep". wear: { head, face, neck } item keys (ITEM_ART)
function drawCat(c, cx, cy, mood, wear) {
  const ink = "#2a2024";
  for (const s of [-1, 1]) {
    ear(cx + s * 10, cy - 18, cx + s * 14, cx + s * 2, cy - 4, c.line);
    ear(cx + s * 10, cy - 17, cx + s * 13, cx + s * 3, cy - 4, c.fur);
    ear(cx + s * 10, cy - 13, cx + s * 11, cx + s * 6, cy - 6, c.ear);
  }
  ell(cx, cy, 14, 11, c.line);
  ell(cx, cy, 13, 10, c.fur);
  if (c.fluffy) {
    for (const s of [-1, 1]) {
      const x = s < 0 ? cx - 16 : cx + 14;
      P(x, cy + 1, 3, 2, c.line); P(x + (s < 0 ? 1 : 0), cy + 1, 2, 1, c.fur);
      P(x + (s < 0 ? 1 : -1), cy + 4, 3, 2, c.line); P(x + (s < 0 ? 2 : -1), cy + 4, 2, 1, c.fur);
    }
    P(cx - 2, cy - 12, 2, 2, c.line); P(cx + 1, cy - 13, 2, 3, c.line);
    P(cx - 1, cy - 11, 2, 2, c.fur); P(cx + 1, cy - 12, 2, 3, c.fur);
  }
  if (c.stripes) {
    P(cx - 5, cy - 9, 2, 3, c.stripes); P(cx - 1, cy - 10, 2, 4, c.stripes); P(cx + 4, cy - 9, 2, 3, c.stripes);
    for (const s of [-1, 1]) { const x = s < 0 ? cx - 13 : cx + 11; P(x, cy, 3, 1, c.stripes); P(x, cy + 3, 3, 1, c.stripes); }
  }
  if (c.blaze) { P(cx - 1, cy - 10, 3, 7, c.blaze); P(cx - 3, cy - 3, 7, 3, c.blaze); ell(cx, cy + 5, 7, 4, c.blaze); }
  if (c.muzzle) ell(cx, cy + 5, 6, 3, c.muzzle);

  for (const s of [-1, 1]) {
    const ex = cx + s * 6, ey = cy + 1;
    if (mood === "sleep") {
      P(ex - 3, ey, 1, 1, ink); P(ex - 2, ey + 1, 5, 1, ink); P(ex + 3, ey, 1, 1, ink);
    } else {
      ell(ex, ey, 3, 4, c.eye);
      ell(ex, ey + 1, 2, 2, "#111");
      P(ex - 2, ey - 3, 2, 2, "#fff"); P(ex + 1, ey + 2, 1, 1, "#fff");
      if (c.lashes) { const ox = s < 0 ? ex - 5 : ex + 4; P(ox, ey - 2, 2, 1, ink); P(ox + (s < 0 ? -1 : 1), ey - 3, 1, 1, ink); }
      if (c.grumpy) P(ex - 3, ey - 4, 7, 3, c.fur);
    }
    if (c.grumpy) for (let i = 0; i < 3; i++) P(ex + s * (2 - i * 2) - 1, ey - 5 + i, 2, 1, ink);
  }
  P(cx - 1, cy + 4, 3, 1, "#ef8399"); P(cx, cy + 5, 1, 1, "#ef8399");
  const m = "#5b3b3f";
  if (c.happy && mood !== "sleep") {
    P(cx - 3, cy + 6, 7, 3, "#7a1e2a"); P(cx - 2, cy + 8, 5, 1, "#f27b8f");
  } else if (c.grumpy) {
    P(cx - 3, cy + 8, 1, 1, m); P(cx - 2, cy + 7, 5, 1, m); P(cx + 3, cy + 8, 1, 1, m);
  } else {
    P(cx - 3, cy + 6, 1, 1, m); P(cx - 2, cy + 7, 2, 1, m); P(cx, cy + 6, 1, 1, m); P(cx + 1, cy + 7, 2, 1, m); P(cx + 3, cy + 6, 1, 1, m);
  }
  if (c.blush) { P(cx - 11, cy + 4, 3, 1, c.blush); P(cx + 9, cy + 4, 3, 1, c.blush); }
  if (c.whisk) for (const s of [-1, 1]) { const x = s < 0 ? cx - 19 : cx + 14; P(x, cy + 4, 6, 1, c.whisk); P(x, cy + 6, 6, 1, c.whisk); }
  if (c.collar) { P(cx - 8, cy + 10, 17, 2, c.collar); ell(cx, cy + 12, 2, 2, "#f9c9d8"); P(cx, cy + 12, 1, 1, c.collar); }
  if (wear) for (const slot of ["neck", "face", "head"]) { const a = ITEM_ART[wear[slot]]; if (a && a.slot === slot) drawItem(a, cx, cy); }
}

// accessories bought with stars (server.js ITEMS lists the same keys and slots).
// Drawn on a half-cat-pixel grid ("sp": 2 sp = 1 cat pixel) for more detail, with a dark outline so they read on any fur.
// Head centre is (0, 0); eyes are at (±12, 2) sp, the top of the head at -22, ear tips at (±20, -36), chin at 22.
const ITEM_OUTLINE = "#2b1c25";
function itemPen(cx, cy, dx, dy, force) {
  const q = (x, y, w, h, c) => P(cx + (x + dx) / 2, cy + (y + dy) / 2, w / 2, h / 2, force || c);
  q.ell = (x, y, rx, ry, c, top = false) => {
    for (let j = -ry; j <= (top ? 0 : ry); j++) { const hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (j / (ry + 0.5)) ** 2))); q(x - hw, y + j, hw * 2 + 1, 1, c); }
  };
  q.ring = (x, y, r, t, c) => {
    for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const d = Math.hypot(i, j); if (d <= r + 0.35 && d > r - t + 0.35) q(x + i, y + j, 1, 1, c); }
  };
  q.tri = (x, tipY, baseY, hw, c) => { for (let y = tipY; y <= baseY; y++) { const w = Math.round((y - tipY) / (baseY - tipY) * hw); q(x - w, y, w * 2 + 1, 1, c); } };
  q.spr = (x, y, rows, pal, k = 1) => rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) { const c = pal[r[i]]; if (c) q(x + i * k, y + j * k, k, k, c); } });
  return q;
}
// outline pass (silhouette shifted 1 sp in 4 directions, in the outline colour), then the item itself
function drawItem(art, cx, cy) {
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) art.body(itemPen(cx, cy, dx, dy, ITEM_OUTLINE), true);
  art.body(itemPen(cx, cy, 0, 0, null), false);
}
const HEART = ["..XXX.XXX..", ".XWWXXXXXX.", "XXWXXXXXXXX", "XXXXXXXXXXX", "XXXXXXXXXXX", ".XXXXXXXXX.", "..XXXXXXX..", "...XXXXX...", "....XXX....", ".....X....."];
const ITEM_ART = {
  glasses: { slot: "face", body(q, o) {                       // round gold frames, tinted lenses
    const gold = "#f0b94a", dark = "#c48a22";
    for (const s of [-1, 1]) {
      if (!o) { q.ell(12 * s, 2, 7, 7, "rgba(200,232,255,.38)"); q(12 * s - 5, -3, 2, 3, "rgba(255,255,255,.95)"); q(12 * s - 3, -4, 2, 1, "rgba(255,255,255,.95)"); }
      q.ring(12 * s, 2, 9, 2, gold);
    }
    q(-4, -1, 8, 2, gold); if (!o) q(-4, 0, 8, 1, dark);
    q(-29, -2, 8, 2, gold); q(21, -2, 8, 2, gold);
  } },
  sunglasses: { slot: "face", body(q, o) {                    // cool shades with a gold rim and a glint
    for (const s of [-1, 1]) {
      q.ell(12 * s, 2, 10, 8, "#f0b94a");
      q.ell(12 * s, 2, 9, 7, "#1f2233");
      if (!o) { q.ell(12 * s, 5, 8, 3, "#33395a"); q(12 * s - 6, -3, 4, 1, "#c9d6ff"); q(12 * s - 6, -2, 1, 2, "#c9d6ff"); q(12 * s - 4, -1, 1, 1, "#c9d6ff"); }
    }
    q(-3, -3, 6, 2, "#f0b94a"); q(-30, -2, 9, 2, "#f0b94a"); q(21, -2, 9, 2, "#f0b94a");
  } },
  heart_glasses: { slot: "face", body(q, o) {                 // two pink hearts
    for (const s of [-1, 1]) q.spr(12 * s - 11, -8, HEART, { X: "#ff4f8b", W: o ? "#ff4f8b" : "#ffd1e0" }, 2);
    q(-2, -2, 4, 2, "#ff4f8b"); q(-30, -3, 8, 2, "#ff4f8b"); q(22, -3, 8, 2, "#ff4f8b");
  } },
  eyepatch: { slot: "face", body(q, o) {                     // pirate patch over the right eye, strap round the head
    for (let i = 0; i <= 30; i++) q(-28 + i, -17 + Math.round(i * 0.42), 2, 2, "#2a2a33");
    q(19, -4, 10, 2, "#2a2a33");
    q.ell(12, 2, 8, 8, "#1f1f27");
    if (!o) { q.ell(12, 1, 6, 6, "#2c2c37"); q(8, -3, 3, 2, "#5a5a6e"); q(7, 8, 10, 1, "#3c3c4a");
              q.spr(10, -1, [".W.", "WWW", ".W."], { W: "#d8d8e4" }, 1); }   // little white cross
  } },
  fedora: { slot: "head", body(q, o) {                        // black fedora with a grey band
    q.ell(0, -24, 28, 4, "#2d2d34");
    q.ell(0, -39, 15, 5, "#2d2d34", true); q(-15, -39, 31, 14, "#2d2d34");
    if (!o) { q(-4, -44, 9, 2, "#1d1d22"); q(-13, -38, 2, 10, "#4a4a55"); q(8, -38, 6, 12, "#24242a"); q(-26, -25, 20, 1, "#4a4a55"); }
    q(-15, -31, 31, 4, "#a0a0ab"); if (!o) q(-15, -31, 31, 1, "#c8c8d2");
  } },
  witch_hat: { slot: "head", body(q, o) {                     // purple pointy hat with a bent tip and a gold buckle
    q.ell(0, -24, 29, 5, "#4b2b6e");
    q.tri(0, -64, -27, 15, "#5e3a8a");
    q.spr(-2, -78, ["......XX", "....XXXX", "..XXXXX.", ".XXXX...", "XXXX....", "XXX....."], { X: "#5e3a8a" }, 2);
    if (!o) { for (let y = -60; y <= -30; y++) { const w = Math.round((y + 64) / 37 * 15); q(Math.round(w * 0.3), y, w - Math.round(w * 0.3) + 1, 1, "#4b2b6e"); }
              q(-26, -25, 24, 1, "#6e4a9c"); q(-6, -52, 2, 2, "#ffd84d"); q(3, -44, 2, 2, "#ffd84d"); q(-3, -38, 1, 1, "#fff3b0"); q(13, -76, 2, 2, "#ffd84d"); }
    q(-15, -32, 31, 5, "#7a4fb0");
    q(-4, -33, 9, 7, "#f0b94a"); if (!o) q(-2, -31, 5, 3, "#7a4fb0");
  } },
  beret: { slot: "head", body(q, o) {                         // red beret tilted to the left
    q.ell(-5, -25, 22, 7, "#d8344a");
    q(-7, -34, 3, 3, "#a3192e");
    if (!o) { q.ell(-11, -28, 9, 3, "#ef5a6c", true); q(-24, -20, 36, 2, "#a3192e"); q(5, -26, 10, 4, "#c02a3f"); }
  } },
  headphones: { slot: "head", body(q, o) {                    // pink headphones: band over the head, cups over the ears
    for (let x = -24; x <= 24; x++) q(x, -22 - Math.round(16 * Math.sqrt(Math.max(0, 1 - (x / 25) ** 2))), 1, 4, "#3a3f4f");
    for (const s of [-1, 1]) { q(25 * s - 2, -10, 4, 8, "#3a3f4f"); q.ell(26 * s, 2, 6, 9, "#ff6fa5"); }
    if (!o) {
      for (let x = -20; x <= 20; x++) q(x, -22 - Math.round(16 * Math.sqrt(Math.max(0, 1 - (x / 25) ** 2))), 1, 1, "#5b6278");
      for (const s of [-1, 1]) { q.ell(26 * s + s, 2, 3, 6, "#e04482"); q(26 * s - 3, -4, 2, 3, "#ffc2da"); }
    }
  } },
  party_hat: { slot: "head", body(q, o) {                     // striped cone, white trim, pompom
    const cols = ["#ff7eb0", "#ffd84d", "#7ec8ff"], dark = ["#e0558f", "#e8b923", "#4fa6e8"];
    for (let y = -58; y <= -20; y++) {
      const w = Math.round((y + 58) / 38 * 14), band = Math.floor((y + 58) / 7) % 3;
      q(-w, y, w * 2 + 1, 1, cols[band]);
      if (!o && w > 2) q(Math.round(w * 0.35), y, w - Math.round(w * 0.35) + 1, 1, dark[band]);   // shaded right side
    }
    if (!o) for (const [x, y] of [[-4, -46], [3, -36], [-7, -30], [6, -26]]) q(x, y, 2, 2, "#ffffff");   // confetti dots
    q(-15, -21, 31, 3, "#ffffff"); if (!o) q(-15, -19, 31, 1, "#e6dce4");
    q.ell(0, -60, 4, 4, "#ffffff"); if (!o) q(-2, -62, 2, 2, "#ffe0ef");
  } },
  beanie: { slot: "head", body(q, o) {                        // knitted hat with a pompom; ear tips peek out
    q.ell(0, -14, 25, 14, "#e85d7a", true);
    if (!o) { q.ell(-6, -20, 8, 4, "#ff8fa8", true); for (let x = -18; x <= 18; x += 6) q(x, -26 + Math.abs(x) / 3, 1, 10 - Math.abs(x) / 3, "#cf4868"); }
    q(-26, -15, 53, 8, "#c43d5c");
    if (!o) for (let x = -24; x <= 24; x += 4) q(x, -15, 2, 8, "#d9566f");
    q.ell(0, -30, 6, 6, "#fff4f7"); if (!o) { q.ell(1, -29, 4, 4, "#f3dfe5"); q(-3, -34, 2, 2, "#ffffff"); }
  } },
  cap: { slot: "head", body(q, o) {                           // blue baseball cap, brim to the right
    q.ell(-2, -14, 22, 13, "#4d8de0", true);
    if (!o) { q.ell(-8, -19, 8, 5, "#77aaf0", true); q(-2, -27, 1, 13, "#3a72c4"); q(-13, -24, 1, 9, "#3a72c4"); q(9, -24, 1, 9, "#3a72c4"); }
    q(10, -16, 22, 4, "#2c5aa8"); if (!o) q(12, -16, 18, 1, "#4d7fd0");
    q(-24, -15, 36, 3, "#2c5aa8");
    q.ell(-2, -28, 2, 1, "#2c5aa8");
    if (!o) q.spr(-9, -23, [".W.W.", "W.W.W", ".WWW.", ".WWW."], { W: "#ffffff" }, 1);   // paw logo
  } },
  bunny_ears: { slot: "head", body(q, o) {                    // white bunny ears on a pink band, one ear flops
    q.ell(-10, -46, 7, 20, "#ffffff");
    q.spr(4, -60, ["...XXXX", "..XXXXXX", ".XXXXXXXX", "XXXXXXXXX", "XXXXXXXX.", "XXXXXXX..", "XXXXXX...", ".XXXXX..."], { X: "#ffffff" }, 2);
    q(6, -46, 12, 22, "#ffffff");
    if (!o) {
      q.ell(-10, -44, 3, 15, "#ffb3c9"); q(10, -44, 4, 18, "#ffb3c9"); q.spr(8, -56, ["..XXX", ".XXXX", "XXXX.", "XXX.."], { X: "#ffb3c9" }, 2);
      q(-15, -60, 2, 6, "#f1e6ea"); q(16, -40, 2, 14, "#f1e6ea");
    }
    q(-22, -26, 45, 5, "#ff8fb3"); if (!o) q(-22, -26, 45, 1, "#ffc0d6");
  } },
  crown: { slot: "head", body(q, o) {                         // gold crown with jewels
    const g = "#ffcf3f", d = "#d99a17", l = "#fff1a8";
    q.tri(-14, -46, -30, 5, g); q.tri(0, -50, -30, 6, g); q.tri(14, -46, -30, 5, g);
    q(-18, -31, 37, 10, g);
    q.ell(-14, -47, 2, 2, l); q.ell(0, -51, 2, 2, l); q.ell(14, -47, 2, 2, l);
    if (!o) {
      q(-18, -23, 37, 2, d); q(-16, -30, 33, 1, l);
      q.ell(0, -26, 3, 3, "#e8344e"); q(-1, -28, 1, 1, "#ffb3bd");
      q.ell(-11, -26, 2, 2, "#3aa0ff"); q.ell(11, -26, 2, 2, "#3aa0ff");
      q(-2, -42, 1, 6, l); q(-15, -39, 1, 5, l); q(13, -39, 1, 5, l);
    }
  } },
  bow: { slot: "head", body(q, o) {                           // big pink bow by the right ear
    const p = "#ff6fa5", d = "#e04482";
    q.spr(6, -34, ["XX.........XX", "XXXX.....XXXX", "XXXXXX.XXXXXX", "XXXXXXXXXXXXX", "XXXXXX.XXXXXX", "XXXX.....XXXX", "XX.........XX"], { X: p }, 2);
    q(16, -24, 5, 12, p); q(23, -24, 5, 12, p);
    if (!o) { q(8, -32, 4, 2, "#ffc2da"); q(28, -32, 4, 2, "#ffc2da"); q(10, -28, 6, 2, d); q(24, -28, 6, 2, d); }
    q.ell(19, -28, 3, 3, d); if (!o) q(18, -30, 1, 1, "#ff9cc4");
  } },
  flower: { slot: "head", body(q, o) {                        // pink flower by the left ear
    const c = "#ffb3d1", x = -18, y = -26;
    for (const [px, py] of [[0, -6], [6, -2], [4, 5], [-4, 5], [-6, -2]]) q.ell(x + px, y + py, 4, 4, c);
    q.ell(x + 8, y + 9, 5, 2, "#6dbf7f");
    if (!o) { for (const [px, py] of [[0, -7], [7, -3], [-7, -3]]) q(x + px - 1, y + py - 1, 2, 2, "#ffe0ee"); q.ell(x, y, 3, 3, "#ffd84d"); q(x - 1, y - 1, 1, 1, "#fff3b0"); }
    else q.ell(x, y, 3, 3, c);
  } },
  scarf: { slot: "neck", body(q, o) {                         // red knitted scarf with white stripes and a tail
    q.ell(0, 21, 25, 5, "#e8344e");
    q(8, 22, 9, 18, "#e8344e");
    if (!o) {
      for (let x = -22; x <= 22; x += 8) q(x, 17, 3, 9, "#ffffff");
      q(8, 30, 9, 3, "#ffffff"); q(8, 23, 9, 1, "#b8213a");
      for (let x = 8; x <= 16; x += 2) q(x, 40, 1, 3, "#e8344e");
    } else q(8, 40, 9, 3, "#e8344e");
  } },
  bowtie: { slot: "neck", body(q, o) {                        // red bow tie under the chin
    q.spr(-13, 20, ["XX.........XX", "XXXX.....XXXX", "XXXXXKKKXXXXX", "XXXXXKKKXXXXX", "XXXXXKKKXXXXX", "XXXX.....XXXX", "XX.........XX"],
      { X: "#e8344e", K: o ? "#e8344e" : "#a3192e" }, 2);
    if (!o) { q(-11, 22, 4, 2, "#ff8f9f"); q(15, 22, 4, 2, "#ff8f9f"); }
  } },
  bell: { slot: "neck", body(q, o) {                          // blue collar with a gold bell
    q(-18, 19, 37, 4, "#4d8de0"); if (!o) q(-18, 19, 37, 1, "#8fbaf0");
    q.ell(0, 28, 6, 6, "#ffd84d");
    if (!o) { q(-4, 30, 9, 1, "#a67c10"); q(-1, 31, 3, 3, "#a67c10"); q(-3, 24, 2, 2, "#fff6c8"); q(-1, 21, 3, 2, "#a67c10"); }
  } },
};

// the item on its own, as big as fits a css x css box, drawn for this screen's pixel density with whole-pixel steps
// so the pixel art stays sharp (shop cards, admin page)
const screenScale = () => Math.max(1, Math.round(window.devicePixelRatio || 1));
function itemArtIcon(key, css = 128) {
  const art = ITEM_ART[key];
  if (!art) return "";
  const dpr = screenScale(), id = "only:" + key + ":" + css + ":" + dpr;
  if (CAT_ICONS[id]) return CAT_ICONS[id];
  const m = document.createElement("canvas"); m.width = m.height = 200;          // measure: 1 px per half cat pixel
  const mc = m.getContext("2d", { willReadFrequently: true });
  withPen(mc, 100, 100, 2, () => drawItem(art, 0, 0));
  const d = mc.getImageData(0, 0, 200, 200).data;
  let x0 = 200, y0 = 200, x1 = 0, y1 = 0;
  for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) if (d[(y * 200 + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const w = x1 - x0 + 1, h = y1 - y0 + 1, sp = Math.max(1, Math.floor((css - 4) * dpr / Math.max(w, h)));   // whole device pixels per half cat pixel
  const c = document.createElement("canvas"); c.width = c.height = css * dpr;
  const ox = Math.round(c.width / 2 - (x0 + w / 2 - 100) * sp), oy = Math.round(c.height / 2 - (y0 + h / 2 - 100) * sp);
  withPen(c.getContext("2d"), ox, oy, 2 * sp, () => drawItem(art, 0, 0));
  return CAT_ICONS[id] = c.toDataURL();
}

// a close-up of one item on the cat: zoomed on the head, the face or the neck
const ITEM_VIEW = { head: { s: 2.3, cy: 82 }, face: { s: 3.3, cy: 46 }, neck: { s: 3.0, cy: 18 } };
function itemIcon(lookKey, key) {
  const art = ITEM_ART[key], v = ITEM_VIEW[art ? art.slot : "head"];
  if (!LOOKS[lookKey]) lookKey = "cream";
  const id = "item:" + lookKey + ":" + key;
  if (CAT_ICONS[id]) return CAT_ICONS[id];
  const c = document.createElement("canvas"); c.width = c.height = 96;
  withPen(c.getContext("2d"), 48, v.cy, v.s, () => drawCat(LOOKS[lookKey], 0, 0, "work", art ? { [art.slot]: key } : null));
  return CAT_ICONS[id] = c.toDataURL();
}

// paws hooked over the monitor's top edge (the edge slopes down to the right)
function drawPaws(c, topY, typing, tick) {
  for (const s of [-1, 1]) {
    const up = typing && ((tick >> 1) + (s > 0 ? 1 : 0)) % 2 ? 1 : 0;
    const px = s * 10, py = topY - 2 - up + s * 5;
    P(px - 3, py, 7, 4, c.line); P(px - 2, py + 1, 5, 2, c.fur);
    P(px - 1, py + 3, 1, 1, c.line); P(px + 1, py + 3, 1, 1, c.line);
  }
}
function drawZzz(tick) {
  const d = (tick >> 1) % 6, c = "#6b5a8a";
  for (const [x, y, n] of [[17, -16 - d, 6], [24, -24 - d, 4]]) {
    P(x, y, n, 1, c); P(x, y + n - 1, n, 1, c);
    for (let i = 1; i < n - 1; i++) P(x + n - 1 - i, y + i, 1, 1, c);
  }
}

// small cat portrait as a data URL (cached per look + what it wears); room above the head for hats and ears
const CAT_ICONS = {};
function catIcon(lookKey, wear) {
  if (!LOOKS[lookKey]) lookKey = "cream";
  const id = lookKey + JSON.stringify(wear || {});
  if (CAT_ICONS[id]) return CAT_ICONS[id];
  const c = document.createElement("canvas"); c.width = c.height = 88;
  withPen(c.getContext("2d"), 44, 56, 1.65, () => drawCat(LOOKS[lookKey], 0, 0, "work", wear));
  return CAT_ICONS[id] = c.toDataURL();
}
