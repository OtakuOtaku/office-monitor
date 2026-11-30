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

// c: a LOOKS entry. mood: "work" | "sleep"
function drawCat(c, cx, cy, mood) {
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

// small cat portrait as a data URL (cached per look)
const CAT_ICONS = {};
function catIcon(lookKey) {
  if (!LOOKS[lookKey]) lookKey = "cream";
  if (CAT_ICONS[lookKey]) return CAT_ICONS[lookKey];
  const c = document.createElement("canvas"); c.width = c.height = 88;
  withPen(c.getContext("2d"), 44, 50, 2, () => drawCat(LOOKS[lookKey], 0, 0, "work"));
  return CAT_ICONS[lookKey] = c.toDataURL();
}
