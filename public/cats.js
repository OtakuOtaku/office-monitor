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
  if (wear) for (const slot of ["neck", "face", "head"]) { const a = ITEM_ART[wear[slot]]; if (a && a.slot === slot) a.draw(cx, cy); }
}

// accessories bought with stars (server.js ITEMS lists the same keys and slots). Drawn in cat pixels; head centre is (cx, cy)
const ITEM_ART = {
  glasses: { slot: "face", draw(cx, cy) {
    const k = "#2a2024";
    for (const s of [-1, 1]) { const ex = cx + s * 6, ey = cy + 1; P(ex - 3, ey - 4, 7, 1, k); P(ex - 3, ey + 4, 7, 1, k); P(ex - 4, ey - 3, 1, 7, k); P(ex + 4, ey - 3, 1, 7, k); }
    P(cx - 2, cy, 4, 1, k); P(cx - 13, cy - 1, 3, 1, k); P(cx + 11, cy - 1, 3, 1, k);
  } },
  sunglasses: { slot: "face", draw(cx, cy) {
    for (const s of [-1, 1]) { const ex = cx + s * 6, ey = cy + 1; P(ex - 4, ey - 3, 9, 6, "#1d1d26"); P(ex - 3, ey - 2, 3, 1, "#6b7a99"); P(ex - 3, ey + 3, 7, 1, "#1d1d26"); }
    P(cx - 2, cy - 1, 4, 1, "#1d1d26"); P(cx - 14, cy - 1, 4, 1, "#1d1d26"); P(cx + 11, cy - 1, 4, 1, "#1d1d26");
  } },
  heart_glasses: { slot: "face", draw(cx, cy) {
    const c = "#ef4f86";
    for (const s of [-1, 1]) {
      const ex = cx + s * 6, ey = cy + 1;
      P(ex - 4, ey - 3, 3, 1, c); P(ex + 1, ey - 3, 3, 1, c); P(ex - 5, ey - 2, 10, 2, c); P(ex - 4, ey, 8, 1, c);
      P(ex - 3, ey + 1, 6, 1, c); P(ex - 2, ey + 2, 4, 1, c); P(ex - 1, ey + 3, 2, 1, c); P(ex - 3, ey - 2, 1, 1, "#ffd1e0");
    }
    P(cx - 1, cy - 1, 2, 1, c);
  } },
  party_hat: { slot: "head", draw(cx, cy) {
    for (let y = cy - 29; y <= cy - 10; y++) { const hw = Math.round((y - (cy - 30)) / 20 * 7); P(cx - hw, y, hw * 2 + 1, 1, Math.floor((y - cy) / 4) % 2 ? "#7fb2ff" : "#ffd36b"); }
    P(cx - 8, cy - 10, 17, 1, "#ffffff"); ell(cx, cy - 31, 2, 2, "#ef6f9a");
  } },
  beanie: { slot: "head", draw(cx, cy) {
    ell(cx, cy - 9, 12, 5, "#e0697f"); P(cx - 12, cy - 7, 25, 3, "#c24c63");
    for (let x = cx - 11; x <= cx + 11; x += 3) P(x, cy - 7, 1, 3, "#e0697f");
    ell(cx, cy - 15, 2, 2, "#ffffff");
  } },
  cap: { slot: "head", draw(cx, cy) {
    ell(cx - 1, cy - 10, 10, 4, "#4a7fd6"); P(cx + 5, cy - 8, 11, 2, "#2f5fae"); P(cx - 2, cy - 15, 2, 1, "#2f5fae"); P(cx - 6, cy - 11, 3, 2, "#ffffff");
  } },
  bunny_ears: { slot: "head", draw(cx, cy) {
    for (const s of [-1, 1]) { const x = cx + s * 5; ell(x, cy - 24, 4, 10, "#d9c9d0"); ell(x, cy - 24, 3, 9, "#ffffff"); ell(x, cy - 23, 1, 6, "#f5a3bb"); }
    P(cx - 9, cy - 14, 19, 2, "#f5a3bb");
  } },
  crown: { slot: "head", draw(cx, cy) {
    const g1 = "#f5c542", g2 = "#d19a1c";
    P(cx - 8, cy - 15, 17, 4, g1); P(cx - 8, cy - 12, 17, 1, g2);
    P(cx - 8, cy - 19, 3, 4, g1); P(cx - 1, cy - 20, 3, 5, g1); P(cx + 6, cy - 19, 3, 4, g1);
    P(cx, cy - 14, 1, 1, "#e0474c"); P(cx - 5, cy - 14, 1, 1, "#4a7fd6"); P(cx + 5, cy - 14, 1, 1, "#4a7fd6");
  } },
  bow: { slot: "head", draw(cx, cy) {
    const bx = cx + 9, by = cy - 12, c = "#ef6f9a";
    P(bx - 5, by - 3, 2, 7, c); P(bx - 3, by - 2, 2, 5, c); P(bx + 4, by - 3, 2, 7, c); P(bx + 2, by - 2, 2, 5, c); P(bx - 1, by - 1, 3, 3, "#c8456f");
  } },
  flower: { slot: "head", draw(cx, cy) {
    const fx = cx - 9, fy = cy - 12, c = "#f7a1c4";
    P(fx - 1, fy - 3, 3, 2, c); P(fx - 1, fy + 2, 3, 2, c); P(fx - 3, fy - 1, 2, 3, c); P(fx + 2, fy - 1, 2, 3, c); P(fx - 1, fy - 1, 3, 3, "#ffd36b");
  } },
  scarf: { slot: "neck", draw(cx, cy) {
    P(cx - 11, cy + 9, 23, 3, "#e0474c"); P(cx - 11, cy + 10, 23, 1, "#ff8a8a"); P(cx + 5, cy + 11, 4, 6, "#e0474c"); P(cx + 5, cy + 16, 1, 1, "#ff8a8a"); P(cx + 7, cy + 16, 1, 1, "#ff8a8a");
  } },
  bowtie: { slot: "neck", draw(cx, cy) {
    const bx = cx, by = cy + 12, c = "#d8344a";
    P(bx - 5, by - 2, 2, 5, c); P(bx - 3, by - 1, 2, 3, c); P(bx + 4, by - 2, 2, 5, c); P(bx + 2, by - 1, 2, 3, c); P(bx - 1, by - 1, 3, 3, "#9e1f30");
  } },
  bell: { slot: "neck", draw(cx, cy) {
    P(cx - 8, cy + 10, 17, 2, "#4a7fd6"); ell(cx, cy + 13, 2, 2, "#ffd36b"); P(cx, cy + 14, 1, 1, "#a37a10"); P(cx - 1, cy + 12, 1, 1, "#fff3c4");
  } },
};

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
