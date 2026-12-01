// Office Monitor - team app: login, isometric team room, chat, away statuses, task board,
// installable on phones (PWA) with push notifications (web-push).
// Env vars:
//   DATA_DIR   folder on a Railway volume where everything is saved (strongly recommended: /data)
//   PORT       (Railway sets this)
//   VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY  optional push keys; otherwise generated once and kept in DATA_DIR/vapid.json
//   VAPID_SUBJECT  optional contact for push services (mailto:... or https://...); defaults to the site's own https address
// On the very first start (no users yet) old logins are imported once from
// DASH_USER/DASH_PASS, DASH_USERS ("u:p,u2:p2"), LOGIN_SEATS ("u=1") and TASK_ADMINS ("u,u2").
// With none of those, the login page asks to create the first admin.

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
let webpush = null;
try { webpush = require("web-push"); } catch { console.warn("WARNING: web-push not installed - push notifications are off (run npm install)"); }

const PORT = process.env.PORT || 3000;
const SEAT_COUNT = 10;                          // desks 1-4 right side, 5-10 left side
const CAT_LOOKS = ["orange", "tuxedo", "white", "grey", "cream", "brown", "bluegrey", "black", "lilac"];
const DEFAULT_LOOK = { 1: "orange", 2: "tuxedo", 3: "white", 4: "grey" };
const ONLINE_MS = 20 * 1000;                    // no sync for this long => offline

// ---------------------------------------------------------------- saved data
const DATA_DIR = process.env.DATA_DIR || "";
if (DATA_DIR) {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {}
  console.log("Saving data in " + DATA_DIR);
} else {
  console.warn("WARNING: DATA_DIR not set - users, chat, statuses and tasks are lost on restart");
}
function loadData(file, fallback) {
  if (!DATA_DIR) return fallback;
  try { return JSON.parse(fs.readFileSync(path.join(DATA_DIR, file), "utf8")); } catch { return fallback; }
}
const saveTimers = {};
function saveData(file, getData) {
  if (!DATA_DIR || saveTimers[file]) return;
  saveTimers[file] = setTimeout(() => {
    saveTimers[file] = null;
    const target = path.join(DATA_DIR, file), tmp = target + ".tmp";
    fs.writeFile(tmp, JSON.stringify(getData()), (err) => {   // write then rename: never a half-written file
      if (err) return console.error("save " + file + ": " + err.message);
      fs.rename(tmp, target, (e) => e && console.error("save " + file + ": " + e.message));
    });
  }, 300);
}
const arr = (v) => (Array.isArray(v) ? v : []);

// ---------------------------------------------------------------- users
// { username, name, role: "admin"|"member", seat: "1".."10"|"", cat, points, salt, hash, created }
const users = arr(loadData("users.json", []));
const saveUsers = () => saveData("users.json", () => users);
const findUser = (u) => users.find((x) => x.username === u);
function setPassword(u, pass) {
  u.salt = crypto.randomBytes(16).toString("hex");
  u.hash = crypto.scryptSync(String(pass), u.salt, 32).toString("hex");
}
function passwordOk(u, pass) {
  if (!u || !u.hash) return false;
  const h = crypto.scryptSync(String(pass), u.salt, 32);
  return crypto.timingSafeEqual(h, Buffer.from(u.hash, "hex"));
}
const validUsername = (s) => /^[a-zA-Z0-9._-]{2,30}$/.test(s);
const validSeat = (s) => s === "" || (/^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= SEAT_COUNT);
function newUser({ username, name, password, role, seat, cat }) {
  const u = { username, name: name || username, role: role === "admin" ? "admin" : "member",
              seat: seat || "", cat: CAT_LOOKS.includes(cat) ? cat : DEFAULT_LOOK[seat] || "cream", points: 0, created: Date.now() };
  setPassword(u, password);
  users.push(u);
  return u;
}
const publicUser = (u) => ({ username: u.username, name: u.name, role: u.role, seat: u.seat, cat: u.cat, points: u.points || 0, wear: u.wear || {} });

// ---------------------------------------------------------------- reward shop: accessories bought with stars (points)
// the artwork lives in public/cats.js ITEM_ART (same keys); admins can rename, re-price or hide items (shop.json)
const ITEMS = [
  { key: "glasses", slot: "face", name: "แว่นกลม", price: 30 },
  { key: "sunglasses", slot: "face", name: "แว่นกันแดด", price: 50 },
  { key: "heart_glasses", slot: "face", name: "แว่นหัวใจ", price: 60 },
  { key: "eyepatch", slot: "face", name: "ผ้าปิดตาข้างเดียว", price: 40 },
  { key: "party_hat", slot: "head", name: "หมวกปาร์ตี้", price: 40 },
  { key: "beanie", slot: "head", name: "หมวกไหมพรม", price: 40 },
  { key: "cap", slot: "head", name: "หมวกแก๊ป", price: 50 },
  { key: "bunny_ears", slot: "head", name: "หูกระต่าย", price: 80 },
  { key: "crown", slot: "head", name: "มงกุฎ", price: 150 },
  { key: "fedora", slot: "head", name: "หมวกเฟดอร่า", price: 70 },
  { key: "witch_hat", slot: "head", name: "หมวกแม่มด", price: 90 },
  { key: "beret", slot: "head", name: "หมวกเบเร่ต์", price: 45 },
  { key: "headphones", slot: "head", name: "หูฟัง", price: 60 },
  { key: "bow", slot: "head", name: "โบว์ชมพู", price: 30 },
  { key: "flower", slot: "head", name: "ดอกไม้ทัดหู", price: 30 },
  { key: "scarf", slot: "neck", name: "ผ้าพันคอแดง", price: 40 },
  { key: "bowtie", slot: "neck", name: "โบว์ไทแดง", price: 35 },
  { key: "bell", slot: "neck", name: "ปลอกคอกระดิ่ง", price: 45 },
  // on the desk (drawn by index.html drawPC / drawDeco)
  { key: "notebook", slot: "pc", name: "โน้ตบุ๊ก", price: 80 },
  { key: "dual_monitor", slot: "pc", name: "จอคู่", price: 120 },
  { key: "gaming_pc", slot: "pc", name: "คอมเกมมิ่ง RGB", price: 150 },
  { key: "pink_monitor", slot: "pc", name: "จอสีชมพู", price: 50 },
  { key: "cactus", slot: "deco", name: "กระบองเพชร", price: 25 },
  { key: "coffee", slot: "deco", name: "กาแฟร้อน", price: 20 },
  { key: "desk_lamp", slot: "deco", name: "โคมไฟตั้งโต๊ะ", price: 40 },
  { key: "lucky_cat", slot: "deco", name: "แมวกวัก", price: 60 },
  { key: "duck", slot: "deco", name: "เป็ดเหลือง", price: 25 },
];
const shopEdits = loadData("shop.json", {}) || {};          // { key: { name, price, on } }
const shopList = () => ITEMS.map((i) => ({ ...i, on: true, ...(shopEdits[i.key] || {}) }));
const shopItem = (key) => shopList().find((i) => i.key === key);
// what each person gets pushed to their phone; changed in the app's 🔔 dialog
const NOTIFY_DEFAULT = { mention: true, task: true, chat: false };
const notifyOf = (u) => ({ ...NOTIFY_DEFAULT, ...(u.notify || {}) });

// import the old Basic Auth logins once
if (!users.length) {
  const logins = new Map();
  if (process.env.DASH_USER) logins.set(process.env.DASH_USER, process.env.DASH_PASS || "");
  for (const pair of (process.env.DASH_USERS || "").split(",")) {
    const i = pair.indexOf(":");
    if (i > 0) logins.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
  }
  const seats = {};
  for (const pair of (process.env.LOGIN_SEATS || "").split(",")) {
    const i = pair.lastIndexOf("=");
    if (i > 0) seats[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
  }
  const admins = (process.env.TASK_ADMINS || "yuyu").split(",").map((s) => s.trim());
  for (const [username, password] of logins) {
    if (!validUsername(username) || !password) continue;
    const seat = validSeat(seats[username] || "") && !users.some((x) => x.seat === seats[username]) ? seats[username] || "" : "";
    newUser({ username, password, seat, role: admins.includes(username) || username === process.env.DASH_USER ? "admin" : "member" });
  }
  if (users.length && !users.some((u) => u.role === "admin")) users[0].role = "admin";
  if (users.length) { console.log("Imported " + users.length + " login(s) from env"); saveUsers(); }
}

// ---------------------------------------------------------------- sessions
const SESSION_MS = 30 * 24 * 3600 * 1000;
const sessions = new Map(Object.entries(loadData("sessions.json", {}) || {}));
const saveSessions = () => saveData("sessions.json", () => Object.fromEntries(sessions));
function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function sessionUser(req) {
  const sid = cookies(req).om_sid;
  const s = sid && sessions.get(sid);
  if (!s || s.exp < Date.now()) return null;
  return findUser(s.username) || null;
}
function startSession(req, res, username) {
  const sid = crypto.randomBytes(24).toString("hex");
  sessions.set(sid, { username, exp: Date.now() + SESSION_MS });
  for (const [k, s] of sessions) if (s.exp < Date.now()) sessions.delete(k);
  saveSessions();
  const secure = req.headers["x-forwarded-proto"] === "https" ? "; Secure" : "";
  res.setHeader("Set-Cookie", `om_sid=${sid}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_MS / 1000}${secure}`);
}
function endSession(req, res) {
  const sid = cookies(req).om_sid;
  if (sid && sessions.delete(sid)) saveSessions();
  res.setHeader("Set-Cookie", "om_sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0");
}
const dropSessionsOf = (username) => { for (const [k, s] of sessions) if (s.username === username) sessions.delete(k); saveSessions(); };

// slow down password guessing: 10 failures per IP per 15 minutes
const failures = new Map();
const clientIp = (req) => (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || req.socket.remoteAddress;
function tooManyFailures(ip) {
  const f = failures.get(ip);
  return f && f.n >= 10 && Date.now() - f.since < 15 * 60 * 1000;
}
function noteFailure(ip) {
  const f = failures.get(ip);
  if (!f || Date.now() - f.since > 15 * 60 * 1000) failures.set(ip, { n: 1, since: Date.now() });
  else f.n++;
}

// ---------------------------------------------------------------- presence, chat, statuses
const presence = new Map();                     // username -> { lastSeen, visible }
const CHAT_MAX = 500;
const chat = arr(loadData("chat.json", [])).slice(-CHAT_MAX);   // { id, t, user, text, sys? }
let chatSeq = chat.length ? chat[chat.length - 1].id : 0;
function addChat(msg) {
  msg.id = ++chatSeq;
  msg.t = Date.now();
  chat.push(msg);
  if (chat.length > CHAT_MAX) chat.splice(0, chat.length - CHAT_MAX);
  saveData("chat.json", () => chat);
  return msg;
}

// activity log (admins only, /log page): status changes, task steps, shop, stars. The chat only has what people type.
// { id, t, user, kind: "status"|"task"|"shop"|"stars", text, to? }  to = only these people (and admins among them) see it
const LOG_MAX = 3000;
const activity = arr(loadData("log.json", []));
let logSeq = activity.reduce((mx, e) => Math.max(mx, e.id || 0), 0);
const saveLog = () => saveData("log.json", () => activity);
function addLog(entry) {
  entry.id = ++logSeq;
  entry.t = entry.t || Date.now();
  activity.push(entry);
  if (activity.length > LOG_MAX) activity.splice(0, activity.length - LOG_MAX);
  saveLog();
  return entry;
}
// move the old system lines out of the chat (they used to be mixed in)
if (chat.some((m) => m.sys)) {
  for (const m of chat.filter((x) => x.sys)) {
    const kind = m.to ? (m.text.startsWith("🎁") ? "stars" : "task") : m.text.startsWith("🛍️") ? "shop" : "status";
    addLog({ user: m.user || m.name, kind, text: m.text, t: m.t, ...(m.to ? { to: m.to } : {}) });
  }
  chat.splice(0, chat.length, ...chat.filter((m) => !m.sys));
  saveData("chat.json", () => chat);
  console.log("Moved system lines from the chat to the activity log");
}

const STATUS_LABELS = { lunch: "🍚 ไปทานข้าว", toilet: "🚻 เข้าห้องน้ำ", meeting: "📞 ประชุม", out: "🚗 ออกไปข้างนอก", wfh: "🏠 WFH",
                        vacation: "🏖️ ลาพักร้อน", sick: "🏥 ลาป่วย", server: "🖥️ ห้อง Server", dept: "🏢 ไปแผนก" };
// rooms in the department building (status "dept" + place). Admins edit the list in หลังบ้าน; saved in depts.json.
// prop = what is drawn in the room (index.html deptProp)
const DEPT_PROPS = ["desk", "calc", "sofa", "printer", "phone", "boxes", "safe", "cabinet", "board", "plant"];
const DEPT_MAX = 12;
const DEFAULT_DEPTS = [
  { key: "acc", name: "บัญชี", icon: "📒", color: "#fde2c8", prop: "calc" },
  { key: "hr", name: "HR", icon: "👥", color: "#e3f2d3", prop: "sofa" },
  { key: "salesadmin", name: "ธุรการขาย", icon: "🧾", color: "#dfe9fb", prop: "printer" },
  { key: "ar", name: "ลูกหนี้", icon: "💳", color: "#f6dcef", prop: "phone" },
  { key: "wh", name: "คลังสินค้า", icon: "📦", color: "#ece3d2", prop: "boxes" },
  { key: "fin", name: "การเงิน", icon: "💰", color: "#fff0c2", prop: "safe" },
  { key: "dcc", name: "DCC", icon: "🗂️", color: "#d9efee", prop: "cabinet" },
  { key: "mkt", name: "การตลาด", icon: "📣", color: "#fadada", prop: "board" },
];
const savedDepts = loadData("depts.json", null);
let depts = Array.isArray(savedDepts) ? savedDepts : DEFAULT_DEPTS.map((d) => ({ ...d }));
const deptOf = (key) => depts.find((d) => d.key === key);
const statusText = (s) => {
  const d = s.status === "dept" && deptOf(s.place);
  return d ? `${d.icon} ไปห้อง${/^[A-Za-z0-9]/.test(d.name) ? " " : ""}${d.name}` : STATUS_LABELS[s.status];
};
const STATUS_TTL = 12 * 3600 * 1000;           // forgotten statuses clear themselves
const LEAVE_TTL = 14 * 24 * 3600 * 1000;       // leave lasts days: kept up to 2 weeks
const ttlOf = (s) => (s.status === "vacation" || s.status === "sick" ? LEAVE_TTL : STATUS_TTL);
const statuses = new Map(arr(loadData("statuses.json", [])).filter((s) => s.user).map((s) => [s.user, s]));
const saveStatuses = () => saveData("statuses.json", () => [...statuses.values()]);

// ---------------------------------------------------------------- push notifications
let vapid = { publicKey: process.env.VAPID_PUBLIC_KEY || "", privateKey: process.env.VAPID_PRIVATE_KEY || "" };
if (webpush && !(vapid.publicKey && vapid.privateKey)) {
  vapid = loadData("vapid.json", null);
  if (!vapid || !vapid.publicKey || !vapid.privateKey) {
    vapid = webpush.generateVAPIDKeys();
    saveData("vapid.json", () => vapid);
    console.log("Generated new push keys" + (DATA_DIR ? "" : " (not saved: DATA_DIR not set, phones must re-enable notifications after a restart)"));
  }
}
let siteOrigin = "";                            // learned from requests, used as the push contact
const vapidSubject = () => process.env.VAPID_SUBJECT || siteOrigin || "mailto:office-monitor@example.com";
// one entry per device: { user, endpoint, keys: { p256dh, auth }, ua, created }
const pushSubs = arr(loadData("push.json", [])).filter((s) => s && s.endpoint && s.keys);
const savePush = () => saveData("push.json", () => pushSubs);
const dropSub = (endpoint) => { const i = pushSubs.findIndex((s) => s.endpoint === endpoint); if (i >= 0) { pushSubs.splice(i, 1); savePush(); } };
const lookingNow = (username) => { const pr = presence.get(username); return !!pr && pr.visible && Date.now() - pr.lastSeen < 6000; };

// send { title, body, url, tag } to every device of these people.
// kinds: the person gets it if any of these settings is on. People looking at the app right now are skipped (they see it already).
function pushTo(usernames, kinds, payload, { force = false } = {}) {
  if (!webpush) return 0;
  let sent = 0;
  for (const name of new Set(usernames)) {
    const u = findUser(name);
    if (!u) continue;
    const pref = notifyOf(u);
    if (!force && (!kinds.some((k) => pref[k]) || lookingNow(name))) continue;
    for (const s of pushSubs.filter((x) => x.user === name)) {
      sent++;
      webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(payload), {
        TTL: 6 * 3600, urgency: kinds.length === 1 && kinds[0] === "chat" ? "normal" : "high",
        vapidDetails: { subject: vapidSubject(), publicKey: vapid.publicKey, privateKey: vapid.privateKey },
      }).catch((e) => {
        if (e.statusCode === 404 || e.statusCode === 410) dropSub(s.endpoint);   // the phone unsubscribed or the app was removed
        else console.warn("push to " + name + " failed: " + (e.statusCode || "") + " " + String(e.body || e.message || "").slice(0, 200));
      });
    }
  }
  return sent;
}

// "@name" or "@username" anywhere in a message (longest name wins, works next to Thai text); @all / @ทุกคน = everyone
function mentionsIn(text) {
  const keys = [];
  for (const u of users) {
    keys.push([u.username.toLowerCase(), u.username]);
    if (u.name) keys.push([u.name.toLowerCase(), u.username]);
  }
  keys.sort((a, b) => b[0].length - a[0].length);
  const low = String(text).toLowerCase(), out = new Set();
  for (let i = low.indexOf("@"); i >= 0; i = low.indexOf("@", i + 1)) {
    if (i > 0 && /[a-z0-9._-]/.test(low[i - 1])) continue;          // e-mail addresses
    const rest = low.slice(i + 1);
    if (/^(all|everyone|ทุกคน)/.test(rest)) { users.forEach((u) => out.add(u.username)); continue; }
    const k = keys.find(([key]) => key && rest.startsWith(key));
    if (k) out.add(k[1]);
  }
  return out;
}

// ---------------------------------------------------------------- tasks
const TASK_POINTS = { normal: 10, urgent: 20 };
const tasks = arr(loadData("tasks.json", []));
let taskSeq = tasks.reduce((mx, t) => Math.max(mx, t.id), 0);
const saveTasks = () => saveData("tasks.json", () => tasks);
const thaiToday = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
function thaiDate(d) {
  try { return new Date(d + "T00:00:00+07:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" }); }
  catch { return d; }
}
// the admin who assigned a task manages it (close, send back, reopen, delete) and is the only admin who sees it.
// If that person was deleted or is no longer an admin, any admin can take the task over.
const canManage = (t, u) => u.role === "admin" && (t.by === u.username || (findUser(t.by) || {}).role !== "admin");
const nameOf = (username) => (findUser(username) || {}).name || username;

// ---------------------------------------------------------------- helpers
function readJson(req, limit, cb) {
  let body = "";
  req.on("data", (c) => {
    body += c;
    if (body.length > limit) req.destroy();
  });
  req.on("end", () => {
    try { cb(null, JSON.parse(body || "{}")); } catch (e) { cb(e, {}); }
  });
}
function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function sendFile(res, file, type) {
  fs.readFile(path.join(__dirname, "public", file), (err, data) =>
    err ? send(res, 404, "not found", "text/plain") : send(res, 200, data, type));
}
const str = (v, max = 200) => (v == null ? "" : String(v).slice(0, max)).trim();

// ---------------------------------------------------------------- server
const PUBLIC_FILES = {
  "/sw.js": "application/javascript; charset=utf-8",
  "/manifest.webmanifest": "application/manifest+json; charset=utf-8",
  "/icon-192.png": "image/png", "/icon-512.png": "image/png", "/icon-maskable.png": "image/png",
  "/apple-touch-icon.png": "image/png", "/badge.png": "image/png",
};
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  const POST = req.method === "POST";

  if (p === "/healthz") return send(res, 200, { ok: true });
  if (!siteOrigin && req.headers["x-forwarded-proto"] === "https" && req.headers.host) siteOrigin = "https://" + req.headers.host;

  // ---- app shell files (no login: browsers fetch the manifest and icons without cookies) ----
  if (req.method === "GET" && PUBLIC_FILES[p]) return sendFile(res, p.slice(1), PUBLIC_FILES[p]);

  // ---- login / setup / logout (no session needed) ----
  if (p === "/api/login-info") return send(res, 200, { setup: users.length === 0 });

  if (POST && p === "/api/setup") {
    return readJson(req, 2048, (err, b) => {
      if (users.length) return send(res, 409, { error: "มีบัญชีแล้ว" });
      const username = str(b.username, 30), password = String(b.password || "");
      if (!validUsername(username)) return send(res, 400, { error: "ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - (2-30 ตัว)" });
      if (password.length < 6) return send(res, 400, { error: "รหัสผ่านอย่างน้อย 6 ตัว" });
      newUser({ username, name: str(b.name, 40) || username, password, role: "admin", seat: "1" });
      saveUsers();
      startSession(req, res, username);
      send(res, 200, { ok: true });
    });
  }

  if (POST && p === "/api/login") {
    return readJson(req, 2048, (err, b) => {
      const ip = clientIp(req);
      if (tooManyFailures(ip)) return send(res, 429, { error: "ลองผิดหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่" });
      const u = findUser(str(b.username, 30));
      if (!passwordOk(u, b.password)) { noteFailure(ip); return send(res, 401, { error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" }); }
      failures.delete(ip);
      startSession(req, res, u.username);
      send(res, 200, { ok: true });
    });
  }

  if (p === "/logout" || (POST && p === "/api/logout")) {
    endSession(req, res);
    if (p === "/logout") { res.writeHead(302, { Location: "/" }); return res.end(); }
    return send(res, 200, { ok: true });
  }

  const me = sessionUser(req);

  // ---- pages ----
  if (req.method === "GET" && p === "/cats.js") return sendFile(res, "cats.js", "application/javascript; charset=utf-8");
  if (req.method === "GET" && (p === "/" || p === "/index.html")) return sendFile(res, me ? "index.html" : "login.html", "text/html; charset=utf-8");
  if (req.method === "GET" && p === "/log") {
    if (!me || me.role !== "admin") { res.writeHead(302, { Location: "/" }); return res.end(); }
    return sendFile(res, "log.html", "text/html; charset=utf-8");
  }
  if (req.method === "GET" && p === "/admin") {
    if (!me || me.role !== "admin") { res.writeHead(302, { Location: "/" }); return res.end(); }
    return sendFile(res, "admin.html", "text/html; charset=utf-8");
  }

  if (!p.startsWith("/api/")) return send(res, 404, { error: "not found" });
  if (!me) return send(res, 401, { error: "login required" });
  const admin = me.role === "admin";

  // ---- everything the page needs, polled every 2 seconds ----
  if (req.method === "GET" && p === "/api/sync") {
    const now = Date.now();
    presence.set(me.username, { lastSeen: now, visible: url.searchParams.get("visible") !== "0" });
    for (const [k, s] of statuses) if (now - s.since > ttlOf(s)) { statuses.delete(k); saveStatuses(); }
    const since = Number(url.searchParams.get("since")) || 0;
    return send(res, 200, {
      me: { ...publicUser(me), notify: notifyOf(me), devices: pushSubs.filter((s) => s.user === me.username).length, owned: me.owned || [] },
      users: users.map((u) => {
        const pr = presence.get(u.username);
        const online = !!pr && now - pr.lastSeen < ONLINE_MS;
        return { ...publicUser(u), online, visible: online && pr.visible };
      }),
      // everyone only sees tasks they were given or manage, and task notes in the chat only reach the two people on the task (msg.to)
      messages: (since ? chat.filter((m) => m.id > since) : chat.slice(-100)).filter((m) => !m.sys),
      statuses: [...statuses.values()],
      tasks: tasks.filter((t) => t.assignee === me.username || canManage(t, me)),
      depts,
      shop: shopList(),
      now,
      today: thaiToday(),
    });
  }

  if (POST && p === "/api/chat") {
    return readJson(req, 4096, (err, b) => {
      const text = str(b.text, 500);
      if (!text) return send(res, 400, { error: "text required" });
      const msg = addChat({ user: me.username, text });
      const tagged = mentionsIn(text);
      tagged.delete(me.username);
      const others = users.map((u) => u.username).filter((u) => u !== me.username && !tagged.has(u));
      pushTo([...tagged], ["mention", "chat"], { title: `💬 ${me.name} เรียกคุณ`, body: text, url: "/?tab=chat", tag: "mention-" + msg.id });
      pushTo(others, ["chat"], { title: `💬 ${me.name}`, body: text, url: "/?tab=chat", tag: "chat" });
      send(res, 200, msg);
    });
  }

  if (POST && p === "/api/status") {
    return readJson(req, 1024, (err, b) => {
      const status = String(b.status || ""), place = status === "dept" ? String(b.place || "") : "";
      if (status && !STATUS_LABELS[status]) return send(res, 400, { error: "bad status" });
      if (status === "dept" && !deptOf(place)) return send(res, 400, { error: "เลือกแผนกก่อน" });
      const prev = statuses.get(me.username);
      const same = prev && prev.status === status && (prev.place || "") === place;
      const next = status ? { user: me.username, status, since: same ? prev.since : Date.now(), ...(place ? { place } : {}) } : null;
      if (next) statuses.set(me.username, next); else statuses.delete(me.username);
      saveStatuses();
      if (!same && (prev || next)) addLog({ user: me.username, kind: "status", text: next ? statusText(next) : "✅ กลับมาที่โต๊ะแล้ว" });
      send(res, 200, { ok: true });
    });
  }

  if (POST && p === "/api/me/password") {
    return readJson(req, 2048, (err, b) => {
      if (!passwordOk(me, b.old)) return send(res, 400, { error: "รหัสผ่านเดิมไม่ถูกต้อง" });
      if (String(b.password || "").length < 6) return send(res, 400, { error: "รหัสผ่านใหม่อย่างน้อย 6 ตัว" });
      setPassword(me, b.password); saveUsers();
      send(res, 200, { ok: true });
    });
  }

  // ---- push notifications for this person ----
  if (req.method === "GET" && p === "/api/push/key") return send(res, 200, { key: webpush ? vapid.publicKey : "" });
  if (POST && p === "/api/push/subscribe") {
    return readJson(req, 4096, (err, b) => {
      const endpoint = str(b.endpoint, 1000), keys = b.keys || {};
      if (!/^https:\/\//.test(endpoint) || !keys.p256dh || !keys.auth) return send(res, 400, { error: "bad subscription" });
      dropSub(endpoint);                        // a device belongs to whoever logged in on it last
      pushSubs.push({ user: me.username, endpoint, keys: { p256dh: str(keys.p256dh, 200), auth: str(keys.auth, 100) },
                      ua: str(req.headers["user-agent"], 200), created: Date.now() });
      while (pushSubs.filter((s) => s.user === me.username).length > 10) pushSubs.splice(pushSubs.findIndex((s) => s.user === me.username), 1);
      savePush();
      send(res, 200, { ok: true });
    });
  }
  if (POST && p === "/api/push/unsubscribe") {
    return readJson(req, 4096, (err, b) => {
      const s = pushSubs.find((x) => x.endpoint === b.endpoint);
      if (s && s.user === me.username) dropSub(s.endpoint);
      send(res, 200, { ok: true });
    });
  }
  if (POST && p === "/api/push/test") {
    const n = pushTo([me.username], [], { title: "🔔 ทดสอบแจ้งเตือน", body: "ถ้าเห็นข้อความนี้ แปลว่าเครื่องนี้รับแจ้งเตือนได้แล้ว 🐾", url: "/", tag: "test" }, { force: true });
    return send(res, n ? 200 : 400, n ? { ok: true, devices: n } : { error: "ยังไม่มีเครื่องที่เปิดแจ้งเตือนไว้" });
  }
  if (POST && p === "/api/me/notify") {
    return readJson(req, 1024, (err, b) => {
      const cur = notifyOf(me);
      for (const k of Object.keys(NOTIFY_DEFAULT)) if (typeof b[k] === "boolean") cur[k] = b[k];
      me.notify = cur; saveUsers();
      send(res, 200, cur);
    });
  }

  // ---- reward shop: buy with stars, then wear (one item per slot) ----
  if (POST && p === "/api/shop/buy") {
    return readJson(req, 1024, (err, b) => {
      const it = shopItem(String(b.item || ""));
      if (!it || !it.on) return send(res, 404, { error: "ไม่มีของชิ้นนี้ในร้าน" });
      me.owned = me.owned || [];
      if (me.owned.includes(it.key)) return send(res, 409, { error: "มีชิ้นนี้แล้ว" });
      if ((me.points || 0) < it.price) return send(res, 400, { error: `ดาวไม่พอ (มี ⭐${me.points || 0} ต้องใช้ ⭐${it.price})` });
      me.points -= it.price;
      me.owned.push(it.key);
      me.wear = { ...(me.wear || {}), [it.slot]: it.key };   // put it on straight away
      saveUsers();
      addLog({ user: me.username, kind: "shop", text: `🛍️ แลก "${it.name}" (⭐${it.price})` });
      send(res, 200, { points: me.points, owned: me.owned, wear: me.wear });
    });
  }
  if (POST && p === "/api/shop/wear") {
    return readJson(req, 1024, (err, b) => {
      const slot = String(b.slot || ""), key = String(b.item || "");
      if (!["head", "face", "neck", "pc", "deco"].includes(slot)) return send(res, 400, { error: "bad slot" });
      const it = key && ITEMS.find((i) => i.key === key);
      if (key && (!it || it.slot !== slot || !(me.owned || []).includes(key))) return send(res, 400, { error: "ยังไม่มีชิ้นนี้" });
      me.wear = { ...(me.wear || {}) };
      if (key) me.wear[slot] = key; else delete me.wear[slot];
      saveUsers();
      send(res, 200, { wear: me.wear });
    });
  }

  // ---- tasks: admins assign/close/send back/reopen/delete; the assignee accepts and submits ----
  if (POST && p === "/api/tasks") {
    if (!admin) return send(res, 403, { error: "เฉพาะ admin สั่งงานได้" });
    return readJson(req, 8192, (err, b) => {
      const title = str(b.title, 120), assignee = String(b.assignee || "");
      const due = /^\d{4}-\d{2}-\d{2}$/.test(String(b.due || "")) ? String(b.due) : "";
      if (!title || !findUser(assignee)) return send(res, 400, { error: "ต้องมีชื่องานและคนรับงาน" });
      const now = Date.now();
      const t = { id: ++taskSeq, title, desc: str(b.desc, 2000), assignee, by: me.username,
                  priority: b.priority === "urgent" ? "urgent" : "normal", due, status: "new", created: now, updated: now, comments: [] };
      tasks.push(t);
      if (tasks.length > 2000) { const i = tasks.findIndex((x) => x.status === "done"); tasks.splice(i < 0 ? 0 : i, 1); }
      saveTasks();
      addLog({ user: me.username, kind: "task", to: [assignee, me.username], text: `📋 สั่งงาน "${t.title}" ให้ ${nameOf(assignee)}${due ? ` (ส่ง ${thaiDate(due)})` : ""}${t.priority === "urgent" ? " 🔥 ด่วน" : ""}` });
      if (assignee !== me.username) pushTo([assignee], ["task"], { title: `📋 งานใหม่จาก ${me.name}${t.priority === "urgent" ? " 🔥 ด่วน" : ""}`,
        body: t.title + (due ? ` · ส่ง ${thaiDate(due)}` : ""), url: "/?tab=tasks&task=" + t.id, tag: "task-" + t.id });
      send(res, 200, t);
    });
  }
  // edit a task after it was given: only the admin who manages it (same rule as close/delete)
  const te = p.match(/^\/api\/tasks\/(\d+)\/edit$/);
  if (POST && te) {
    return readJson(req, 8192, (err, b) => {
      const t = tasks.find((x) => x.id === Number(te[1]));
      if (!t) return send(res, 404, { error: "ไม่พบงาน" });
      if (!canManage(t, me)) return send(res, 403, { error: "แก้ได้เฉพาะคนที่สั่งงานนี้" });
      const title = str(b.title, 120), assignee = String(b.assignee || "");
      const due = /^\d{4}-\d{2}-\d{2}$/.test(String(b.due || "")) ? String(b.due) : "";
      if (!title || !findUser(assignee)) return send(res, 400, { error: "ต้องมีชื่องานและคนรับงาน" });
      const priority = b.priority === "urgent" ? "urgent" : "normal", desc = str(b.desc, 2000);
      const changes = [];
      if (title !== t.title) changes.push(`ชื่อ "${t.title}" → "${title}"`);
      if (assignee !== t.assignee) changes.push(`คนรับ ${nameOf(t.assignee)} → ${nameOf(assignee)}`);
      if (due !== t.due) changes.push(`กำหนดส่ง ${due ? thaiDate(due) : "ไม่กำหนด"}`);
      if (priority !== t.priority) changes.push(priority === "urgent" ? "🔥 ด่วน" : "ปกติ");
      if (desc !== t.desc) changes.push("รายละเอียด");
      if (!changes.length) return send(res, 200, t);
      const oldAssignee = t.assignee;
      Object.assign(t, { title, assignee, due, priority, desc, updated: Date.now() });
      if (assignee !== oldAssignee && t.status === "doing") t.status = "new";   // the new person has to accept it
      saveTasks();
      addLog({ user: me.username, kind: "task", to: [...new Set([oldAssignee, assignee, t.by])], text: `✏️ แก้งาน "${t.title}": ${changes.join(", ")}` });
      const payload = (ttl) => ({ title: ttl, body: t.title + (due ? ` · ส่ง ${thaiDate(due)}` : ""), url: "/?tab=tasks&task=" + t.id, tag: "task-" + t.id });
      if (assignee !== me.username) pushTo([assignee], ["task"], payload(assignee !== oldAssignee ? `📋 งานใหม่จาก ${me.name}` : `✏️ ${me.name} แก้ไขงาน`));
      send(res, 200, t);
    });
  }
  const tm = p.match(/^\/api\/tasks\/(\d+)\/(accept|submit|close|sendback|reopen|delete|comment)$/);
  if (POST && tm) {
    return readJson(req, 4096, (err, b) => {
      const t = tasks.find((x) => x.id === Number(tm[1]));
      if (!t) return send(res, 404, { error: "ไม่พบงาน" });
      const act = tm[2], mine = t.assignee === me.username, boss = canManage(t, me), text = str(b.text, 1000);
      const note = (msg) => addLog({ user: me.username, kind: "task", to: [t.assignee, t.by], text: msg });
      const award = (sign) => {                 // fixed points for the assignee when a task is closed
        const u = findUser(t.assignee); if (!u) return;
        if (sign > 0) { t.awarded = TASK_POINTS[t.priority] || 10; u.points = (u.points || 0) + t.awarded; }
        else { u.points = Math.max(0, (u.points || 0) - (t.awarded || 0)); t.awarded = 0; }
        saveUsers();
      };
      // the other side of the task hears about it: the assigner for the assignee's actions, the assignee for everyone else's
      const tell = (title, body) => pushTo([mine ? t.by : t.assignee].filter((u) => u !== me.username), ["task"],
        { title, body: body || t.title, url: "/?tab=tasks&task=" + t.id, tag: "task-" + t.id });
      const PUSH = {
        accept:   () => tell(`🔨 ${me.name} รับงานแล้ว`),
        submit:   () => tell(`📤 ${me.name} ส่งงานรอตรวจ`, t.title + (text ? ` · ${text}` : "")),
        close:    () => tell(`✅ ปิดงานแล้ว +${t.awarded || 0} คะแนน`),
        sendback: () => tell("↩️ งานถูกส่งกลับให้แก้", t.title + (text ? ` · ${text}` : "")),
        reopen:   () => tell("🔁 งานถูกเปิดใหม่"),
      };
      const move = (to, ok, msg, after) => {
        if (!ok) return send(res, 409, { error: "ทำขั้นตอนนี้ไม่ได้ตอนนี้" });
        t.status = to; t.updated = Date.now();
        if (text) t.comments.push({ by: me.username, t: Date.now(), text });
        if (after) after();
        saveTasks(); note(msg); PUSH[act](); send(res, 200, t);
      };
      if (act === "accept")   return move("doing",  mine && t.status === "new", `🔨 รับงาน "${t.title}"`);
      if (act === "submit")   return move("review", mine && (t.status === "new" || t.status === "doing"), `📤 ส่งงาน "${t.title}" รอตรวจ`);
      if (act === "close")    return move("done",   boss && t.status !== "done", `✅ ปิดงาน "${t.title}" ของ ${nameOf(t.assignee)} +${TASK_POINTS[t.priority] || 10} คะแนน`, () => award(1));
      if (act === "sendback") return move("doing",  boss && t.status === "review", `↩️ ส่งงาน "${t.title}" กลับไปแก้${text ? `: ${text}` : ""}`);
      if (act === "reopen")   return move("doing",  boss && t.status === "done", `🔁 เปิดงาน "${t.title}" ใหม่`, () => award(-1));
      if (act === "delete") {
        if (!boss) return send(res, 403, { error: "เฉพาะคนที่สั่งงานนี้" });
        tasks.splice(tasks.indexOf(t), 1); saveTasks();
        return send(res, 200, { ok: true });
      }
      if (!boss && !mine) return send(res, 403, { error: "คอมเมนต์ได้เฉพาะคนสั่งและคนรับงาน" });
      if (!text) return send(res, 400, { error: "ใส่ข้อความก่อน" });
      t.comments.push({ by: me.username, t: Date.now(), text });
      if (t.comments.length > 200) t.comments.shift();
      t.updated = Date.now(); saveTasks();
      tell(`💬 ${me.name} คอมเมนต์งาน`, `${t.title}: ${text}`);
      send(res, 200, t);
    });
  }

  // ---- admin: people and permissions ----
  if (p.startsWith("/api/admin/")) {
    if (!admin) return send(res, 403, { error: "เฉพาะ admin" });
    // activity log, newest first. Task lines that name people are only shown to admins who are one of them (like the task board)
    if (req.method === "GET" && p === "/api/admin/log") {
      const kind = url.searchParams.get("kind") || "", who = url.searchParams.get("user") || "", since = Number(url.searchParams.get("since")) || 0;
      const list = activity.filter((e) => e.id > since && (!e.to || e.to.includes(me.username)) && (!kind || e.kind === kind) && (!who || e.user === who || (e.to || []).includes(who)));
      return send(res, 200, { entries: list.slice(-400).reverse(), users: users.map((u) => ({ username: u.username, name: u.name, cat: u.cat, seat: u.seat, wear: u.wear || {} })) });
    }
    if (req.method === "GET" && p === "/api/admin/users") return send(res, 200, { users: users.map(publicUser), seats: SEAT_COUNT, looks: CAT_LOOKS, me: me.username, depts, deptProps: DEPT_PROPS, deptMax: DEPT_MAX, shop: shopList() });

    // reward shop: rename, re-price, hide/show items. Items people already bought stay theirs.
    if (POST && p === "/api/admin/shop") {
      return readJson(req, 16384, (err, b) => {
        const items = b.items || {};
        for (const it of ITEMS) {
          const e = items[it.key];
          if (!e) continue;
          const price = Math.round(Number(e.price));
          if (!Number.isFinite(price) || price < 0 || price > 100000) return send(res, 400, { error: `ราคาของ "${it.name}" ไม่ถูกต้อง` });
          shopEdits[it.key] = { name: str(e.name, 30) || it.name, price, on: e.on !== false };
        }
        saveData("shop.json", () => shopEdits);
        send(res, 200, { shop: shopList() });
      });
    }

    // department rooms: the page sends the whole list (in room order)
    if (POST && p === "/api/admin/depts") {
      return readJson(req, 16384, (err, b) => {
        if (!Array.isArray(b.depts)) return send(res, 400, { error: "bad list" });
        if (b.depts.length > DEPT_MAX) return send(res, 400, { error: `ได้สูงสุด ${DEPT_MAX} แผนก` });
        const out = [], used = new Set();
        for (const d of b.depts) {
          const name = str(d && d.name, 30);
          if (!name) return send(res, 400, { error: "ใส่ชื่อแผนกให้ครบทุกแถว" });
          let key = /^[a-zA-Z0-9_-]{1,20}$/.test(String(d.key || "")) && !used.has(d.key) ? d.key : "";
          while (!key || used.has(key)) key = "d" + crypto.randomBytes(3).toString("hex");
          used.add(key);
          out.push({ key, name, icon: str(d.icon, 8) || "🏢", color: /^#[0-9a-fA-F]{6}$/.test(String(d.color)) ? d.color : "#efe7f1",
                     prop: DEPT_PROPS.includes(d.prop) ? d.prop : "desk" });
        }
        depts = out;
        saveData("depts.json", () => depts);
        let moved = false;                       // people in a room that was removed go back to their desk
        for (const [k, s] of statuses) if (s.status === "dept" && !deptOf(s.place)) { statuses.delete(k); moved = true; }
        if (moved) saveStatuses();
        send(res, 200, { depts });
      });
    }

    const seatTaken = (seat, except) => seat && users.find((x) => x.seat === seat && x.username !== except);
    if (POST && p === "/api/admin/users") {
      return readJson(req, 4096, (err, b) => {
        const username = str(b.username, 30), seat = String(b.seat || "");
        if (!validUsername(username)) return send(res, 400, { error: "ชื่อผู้ใช้ใช้ได้เฉพาะ a-z 0-9 . _ - (2-30 ตัว)" });
        if (findUser(username)) return send(res, 409, { error: "มีชื่อผู้ใช้นี้แล้ว" });
        if (String(b.password || "").length < 6) return send(res, 400, { error: "รหัสผ่านอย่างน้อย 6 ตัว" });
        if (!validSeat(seat)) return send(res, 400, { error: "เลขโต๊ะไม่ถูกต้อง" });
        const taken = seatTaken(seat);
        if (taken) return send(res, 409, { error: `โต๊ะ ${seat} เป็นของ ${taken.name} อยู่` });
        const u = newUser({ username, name: str(b.name, 40), password: b.password, role: b.role, seat, cat: b.cat });
        saveUsers();
        send(res, 200, publicUser(u));
      });
    }
    const um = p.match(/^\/api\/admin\/users\/([^/]+)(\/delete)?$/);
    if (POST && um) {
      const u = findUser(decodeURIComponent(um[1]));
      if (!u) return send(res, 404, { error: "ไม่พบผู้ใช้" });
      const otherAdmins = users.filter((x) => x.role === "admin" && x !== u).length;
      if (um[2]) {
        if (u === me) return send(res, 400, { error: "ลบบัญชีตัวเองไม่ได้" });
        users.splice(users.indexOf(u), 1);
        dropSessionsOf(u.username); statuses.delete(u.username); saveStatuses(); saveUsers();
        for (const s of pushSubs.filter((x) => x.user === u.username)) dropSub(s.endpoint);
        return send(res, 200, { ok: true });
      }
      return readJson(req, 4096, (err, b) => {
        if (b.name !== undefined) u.name = str(b.name, 40) || u.username;
        if (b.role !== undefined) {
          const role = b.role === "admin" ? "admin" : "member";
          if (role === "member" && u.role === "admin" && !otherAdmins) return send(res, 400, { error: "ต้องมี admin อย่างน้อย 1 คน" });
          u.role = role;
        }
        if (b.seat !== undefined) {
          const seat = String(b.seat || "");
          if (!validSeat(seat)) return send(res, 400, { error: "เลขโต๊ะไม่ถูกต้อง" });
          const taken = seatTaken(seat, u.username);
          if (taken) return send(res, 409, { error: `โต๊ะ ${seat} เป็นของ ${taken.name} อยู่` });
          u.seat = seat;
        }
        if (b.cat !== undefined && CAT_LOOKS.includes(b.cat)) u.cat = b.cat;
        if (b.points !== undefined && Number.isFinite(Number(b.points))) u.points = Math.max(0, Math.round(Number(b.points)));
        if (b.addPoints !== undefined && Number.isFinite(Number(b.addPoints))) {          // "+ ให้ดาว" box
          const n = Math.round(Number(b.addPoints));
          u.points = Math.max(0, (u.points || 0) + n);
          addLog({ user: me.username, kind: "stars", text: `🎁 ${n > 0 ? "ให้ดาว" : "หักดาว"} ${nameOf(u.username)} ${n > 0 ? "+" : ""}${n} ⭐ (เหลือ ⭐${u.points})` });
        }
        if (b.password) {
          if (String(b.password).length < 6) return send(res, 400, { error: "รหัสผ่านอย่างน้อย 6 ตัว" });
          setPassword(u, b.password); if (u !== me) dropSessionsOf(u.username);
        }
        saveUsers();
        send(res, 200, publicUser(u));
      });
    }
  }

  send(res, 404, { error: "not found" });
});

server.listen(PORT, () => console.log(`Office Monitor listening on :${PORT}`));
