// Office Monitor - team app: login, isometric team room, chat, away statuses, task board.
// No dependencies. Env vars:
//   DATA_DIR   folder on a Railway volume where everything is saved (strongly recommended: /data)
//   PORT       (Railway sets this)
// On the very first start (no users yet) old logins are imported once from
// DASH_USER/DASH_PASS, DASH_USERS ("u:p,u2:p2"), LOGIN_SEATS ("u=1") and TASK_ADMINS ("u,u2").
// With none of those, the login page asks to create the first admin.

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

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
const publicUser = (u) => ({ username: u.username, name: u.name, role: u.role, seat: u.seat, cat: u.cat, points: u.points || 0 });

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

const STATUS_LABELS = { lunch: "🍚 ไปทานข้าว", toilet: "🚻 เข้าห้องน้ำ", meeting: "📞 ประชุม", out: "🚗 ออกไปข้างนอก", wfh: "🏠 WFH" };
const STATUS_TTL = 12 * 3600 * 1000;           // forgotten statuses clear themselves
const statuses = new Map(arr(loadData("statuses.json", [])).filter((s) => s.user).map((s) => [s.user, s]));
const saveStatuses = () => saveData("statuses.json", () => [...statuses.values()]);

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
const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");
  const p = url.pathname;
  const POST = req.method === "POST";

  if (p === "/healthz") return send(res, 200, { ok: true });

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
    for (const [k, s] of statuses) if (now - s.since > STATUS_TTL) { statuses.delete(k); saveStatuses(); }
    const since = Number(url.searchParams.get("since")) || 0;
    return send(res, 200, {
      me: publicUser(me),
      users: users.map((u) => {
        const pr = presence.get(u.username);
        const online = !!pr && now - pr.lastSeen < ONLINE_MS;
        return { ...publicUser(u), online, visible: online && pr.visible };
      }),
      messages: since ? chat.filter((m) => m.id > since) : chat.slice(-100),
      statuses: [...statuses.values()],
      tasks,
      now,
      today: thaiToday(),
    });
  }

  if (POST && p === "/api/chat") {
    return readJson(req, 4096, (err, b) => {
      const text = str(b.text, 500);
      if (!text) return send(res, 400, { error: "text required" });
      send(res, 200, addChat({ user: me.username, text }));
    });
  }

  if (POST && p === "/api/status") {
    return readJson(req, 1024, (err, b) => {
      const status = String(b.status || "");
      if (status && !STATUS_LABELS[status]) return send(res, 400, { error: "bad status" });
      const prev = statuses.get(me.username);
      if (status) statuses.set(me.username, { user: me.username, status, since: prev && prev.status === status ? prev.since : Date.now() });
      else statuses.delete(me.username);
      saveStatuses();
      if ((prev ? prev.status : "") !== status) addChat({ user: me.username, sys: true, text: status ? STATUS_LABELS[status] : "✅ กลับมาที่โต๊ะแล้ว" });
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
      addChat({ user: me.username, sys: true, text: `📋 สั่งงาน "${t.title}" ให้ ${nameOf(assignee)}${due ? ` (ส่ง ${thaiDate(due)})` : ""}${t.priority === "urgent" ? " 🔥 ด่วน" : ""}` });
      send(res, 200, t);
    });
  }
  const tm = p.match(/^\/api\/tasks\/(\d+)\/(accept|submit|close|sendback|reopen|delete|comment)$/);
  if (POST && tm) {
    return readJson(req, 4096, (err, b) => {
      const t = tasks.find((x) => x.id === Number(tm[1]));
      if (!t) return send(res, 404, { error: "ไม่พบงาน" });
      const act = tm[2], mine = t.assignee === me.username, text = str(b.text, 1000);
      const note = (msg) => addChat({ user: me.username, sys: true, text: msg });
      const award = (sign) => {                 // fixed points for the assignee when a task is closed
        const u = findUser(t.assignee); if (!u) return;
        if (sign > 0) { t.awarded = TASK_POINTS[t.priority] || 10; u.points = (u.points || 0) + t.awarded; }
        else { u.points = Math.max(0, (u.points || 0) - (t.awarded || 0)); t.awarded = 0; }
        saveUsers();
      };
      const move = (to, ok, msg, after) => {
        if (!ok) return send(res, 409, { error: "ทำขั้นตอนนี้ไม่ได้ตอนนี้" });
        t.status = to; t.updated = Date.now();
        if (text) t.comments.push({ by: me.username, t: Date.now(), text });
        if (after) after();
        saveTasks(); note(msg); send(res, 200, t);
      };
      if (act === "accept")   return move("doing",  mine && t.status === "new", `🔨 รับงาน "${t.title}"`);
      if (act === "submit")   return move("review", mine && (t.status === "new" || t.status === "doing"), `📤 ส่งงาน "${t.title}" รอตรวจ`);
      if (act === "close")    return move("done",   admin && t.status !== "done", `✅ ปิดงาน "${t.title}" ของ ${nameOf(t.assignee)} +${TASK_POINTS[t.priority] || 10} คะแนน`, () => award(1));
      if (act === "sendback") return move("doing",  admin && t.status === "review", `↩️ ส่งงาน "${t.title}" กลับไปแก้${text ? `: ${text}` : ""}`);
      if (act === "reopen")   return move("doing",  admin && t.status === "done", `🔁 เปิดงาน "${t.title}" ใหม่`, () => award(-1));
      if (act === "delete") {
        if (!admin) return send(res, 403, { error: "เฉพาะ admin" });
        tasks.splice(tasks.indexOf(t), 1); saveTasks();
        return send(res, 200, { ok: true });
      }
      if (!admin && !mine) return send(res, 403, { error: "คอมเมนต์ได้เฉพาะคนสั่งและคนรับงาน" });
      if (!text) return send(res, 400, { error: "ใส่ข้อความก่อน" });
      t.comments.push({ by: me.username, t: Date.now(), text });
      if (t.comments.length > 200) t.comments.shift();
      t.updated = Date.now(); saveTasks();
      send(res, 200, t);
    });
  }

  // ---- admin: people and permissions ----
  if (p.startsWith("/api/admin/")) {
    if (!admin) return send(res, 403, { error: "เฉพาะ admin" });
    if (req.method === "GET" && p === "/api/admin/users") return send(res, 200, { users: users.map(publicUser), seats: SEAT_COUNT, looks: CAT_LOOKS, me: me.username });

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
