// Office Monitor web - receives reports from agents, serves the dashboard.
// No dependencies. Env vars:
//   AGENT_TOKEN  (required) token agents send as "Authorization: Bearer ..."
//   DASH_USER / DASH_PASS (optional) basic auth for the dashboard
//   DASH_USERS   (optional) more logins: "user1:pass1,user2:pass2"
//   LOGIN_SEATS  (optional) desk per login for the chat: "user1=1,user2=2"
//   TASK_ADMINS  (optional, default "yuyu") logins that can assign and close tasks
//   DATA_DIR     (optional) folder (Railway volume) where chat, statuses and tasks are saved
//   OFFLINE_SEC  (optional, default 30) seconds without a report => offline
//   PORT         (Railway sets this)

const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 3000;
const AGENT_TOKEN = process.env.AGENT_TOKEN || "";
const DASH_USER = process.env.DASH_USER || "";
const DASH_PASS = process.env.DASH_PASS || "";
const OFFLINE_SEC = Number(process.env.OFFLINE_SEC || 30);
// fixed seats; seats not listed here are filled with any other machine
const DEFAULT_SEAT_MAP = "1=LAPTOP-OCLCMUQ5,2=NB0023,3=NB0052,4=NB0040";

if (!AGENT_TOKEN) console.warn("WARNING: AGENT_TOKEN not set - agent reports will be rejected");

const machines = new Map(); // hostname -> { ...status, lastSeen }

// ---- saved data: chat, statuses, tasks ----
// Always kept in memory. With DATA_DIR (a Railway volume, e.g. /data) it is also written to
// JSON files there, so it survives restarts and redeploys.
const DATA_DIR = process.env.DATA_DIR || "";
if (DATA_DIR) {
  try { fs.mkdirSync(DATA_DIR, { recursive: true }); } catch {}
  console.log("Saving data in " + DATA_DIR);
} else {
  console.warn("WARNING: DATA_DIR not set - chat, statuses and tasks are lost on restart");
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
  }, 500);
}

// ---- team chat ----
const CHAT_MAX = 500;
const chat = []; // { id, t, name, seat, text, sys? }
{
  const saved = loadData("chat.json", []);
  if (Array.isArray(saved)) chat.push(...saved.slice(-CHAT_MAX));
}
let chatSeq = chat.length ? chat[chat.length - 1].id : 0;
const viewers = new Map(); // name -> { name, seat, lastSeen }
const logoutTokens = new Map(); // logout click id -> expiry (see /logout)
function addChat(msg) {
  msg.id = ++chatSeq;
  msg.t = Date.now();
  chat.push(msg);
  if (chat.length > CHAT_MAX) chat.splice(0, chat.length - CHAT_MAX);
  saveData("chat.json", () => chat);
  return msg;
}

// ---- away status (set by the buttons under the chat) ----
const STATUS_LABELS = { lunch: "🍚 ไปทานข้าว", meeting: "📞 ประชุม", out: "🚗 ออกไปข้างนอก", wfh: "🏠 WFH" };
const STATUS_TTL = 12 * 3600 * 1000;           // forgotten statuses clear themselves
// "s:<seat>" or "n:<name>" -> { key, seat, name, status, since }
const statuses = new Map((loadData("statuses.json", []) || []).map((s) => [s.key, s]));
const saveStatuses = () => saveData("statuses.json", () => [...statuses.values()]);

// ---- tasks: สั่งงาน / ตามงาน ----
// TASK_ADMINS (logins, default "yuyu") create, close, send back, reopen and delete tasks.
// The assignee accepts and submits. People are known by their dashboard login (DASH_USERS).
const TASK_ADMINS = (process.env.TASK_ADMINS || "yuyu").split(",").map((s) => s.trim()).filter(Boolean);
const TASK_STATUS = { new: "🆕 ใหม่", doing: "🔨 กำลังทำ", review: "📤 รอตรวจ", done: "✅ ปิดแล้ว" };
const tasks = Array.isArray(loadData("tasks.json", [])) ? loadData("tasks.json", []) : [];
let taskSeq = tasks.reduce((mx, t) => Math.max(mx, t.id), 0);
const saveTasks = () => saveData("tasks.json", () => tasks);
const thaiToday = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
function thaiDate(d) {
  try { return new Date(d + "T00:00:00+07:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", timeZone: "Asia/Bangkok" }); }
  catch { return d; }
}

// seat number -> HOSTNAME. SEAT_MAP="1=PC-NAME-A,2=PC-NAME-B,..." (env var overrides the default)
function seatMap() {
  const seats = {};
  (process.env.SEAT_MAP || DEFAULT_SEAT_MAP).split(",").forEach((pair) => {
    const [seat, host] = pair.split("=").map((s) => (s || "").trim());
    if (seat && host) seats[seat] = host.toUpperCase();
  });
  return seats;
}

// Device links: the agent installer puts a desktop shortcut "?pc=HOST&k=KEY" on each PC.
// KEY = HMAC-SHA256(AGENT_TOKEN, "chat:" + HOST) first 32 hex chars, so a link can't be forged
// for another machine. Chatting from that link locks you to that machine's seat.
function deviceKey(pc) {
  return crypto.createHmac("sha256", AGENT_TOKEN).update("chat:" + pc).digest("hex").slice(0, 32);
}
function device(pc, k) {
  pc = (str(pc, 64) || "").trim().toUpperCase();
  k = String(k || "");
  if (!AGENT_TOKEN || !pc || k.length !== 32) return null;
  if (!crypto.timingSafeEqual(Buffer.from(k), Buffer.from(deviceKey(pc)))) return null;
  const seats = seatMap();
  return { pc, seat: Object.keys(seats).find((s) => seats[s] === pc) || "" };
}

function readJson(req, limit, cb) {
  let body = "";
  req.on("data", (c) => {
    body += c;
    if (body.length > limit) req.destroy();
  });
  req.on("end", () => {
    try {
      cb(null, JSON.parse(body.replace(/^﻿/, "")));
    } catch (e) {
      cb(e);
    }
  });
}

function send(res, code, body, type = "application/json") {
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store" });
  res.end(typeof body === "string" || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}

// Shared dashboard logins: DASH_USER/DASH_PASS plus any in DASH_USERS ("user1:pass1,user2:pass2")
const DASH_LOGINS = new Map();
if (DASH_USER) DASH_LOGINS.set(DASH_USER, DASH_PASS);
for (const pair of (process.env.DASH_USERS || "").split(",")) {
  const i = pair.indexOf(":");
  const u = (i > 0 ? pair.slice(0, i) : "").trim();
  if (u) DASH_LOGINS.set(u, pair.slice(i + 1).trim());
}

// which login name the browser used ("" when logins are off or none was sent)
function loginOf(req) {
  if (!DASH_LOGINS.size) return "";
  const h = req.headers.authorization || "";
  if (!h.startsWith("Basic ")) return "";
  const s = Buffer.from(h.slice(6), "base64").toString();
  const i = s.indexOf(":");
  return i > 0 ? s.slice(0, i) : "";
}
// LOGIN_SEATS="yuyu=1,nok=2": a login always gets that desk's cat, from any browser
function loginSeats() {
  const out = {};
  for (const pair of (process.env.LOGIN_SEATS || "").split(",")) {
    const i = pair.lastIndexOf("=");
    const u = (i > 0 ? pair.slice(0, i) : "").trim(), s = pair.slice(i + 1).trim();
    if (u && /^[1-4]$/.test(s)) out[u] = s;
  }
  return out;
}
// who is chatting: login seat first, then the device shortcut
function identity(req, pc, k) {
  const login = loginOf(req);
  const dev = device(pc, k);
  const seat = loginSeats()[login] || (dev ? dev.seat : "");
  return { login, pc: dev ? dev.pc : "", devOk: !!dev, seat };
}

function dashAuthOk(req) {
  if (!DASH_LOGINS.size) return true;
  const h = req.headers.authorization || "";
  if (!h.startsWith("Basic ")) return false;
  const s = Buffer.from(h.slice(6), "base64").toString();
  const i = s.indexOf(":");
  if (i < 0) return false;
  const u = s.slice(0, i), p = s.slice(i + 1);
  return DASH_LOGINS.has(u) && DASH_LOGINS.get(u) === p;
}

function str(v, max = 200) {
  return typeof v === "string" ? v.slice(0, max) : v == null ? null : String(v).slice(0, max);
}
function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function sanitize(s) {
  return {
    hostname: str(s.hostname, 64),
    user: str(s.user, 100),
    os: str(s.os, 100),
    cpu: num(s.cpu),
    ramUsedGB: num(s.ramUsedGB),
    ramTotalGB: num(s.ramTotalGB),
    uptimeH: num(s.uptimeH),
    topProcs: Array.isArray(s.topProcs)
      ? s.topProcs.slice(0, 5).map((p) => ({ name: str(p && p.name, 80), cpu: num(p && p.cpu) }))
      : [],
    apps: Array.isArray(s.apps)
      ? s.apps.slice(0, 10).map((a) => ({ name: str(a && a.name, 60), desc: str(a && a.desc, 80), memMB: num(a && a.memMB), cpu: num(a && a.cpu) }))
      : [],
    activeWindow:
      s.activeWindow && typeof s.activeWindow === "object"
        ? { app: str(s.activeWindow.app, 80), title: str(s.activeWindow.title, 200) }
        : null,
  };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://x");

  if (req.method === "POST" && url.pathname === "/api/report") {
    if (!AGENT_TOKEN || req.headers.authorization !== `Bearer ${AGENT_TOKEN}`) {
      return send(res, 401, { error: "unauthorized" });
    }
    let body = "";
    req.on("data", (c) => {
      body += c;
      if (body.length > 64 * 1024) req.destroy();
    });
    req.on("end", () => {
      try {
        const s = sanitize(JSON.parse(body.replace(/^﻿/, "")));
        if (!s.hostname) return send(res, 400, { error: "hostname required" });
        machines.set(s.hostname, { ...s, lastSeen: Date.now() });
        send(res, 200, { ok: true });
      } catch {
        send(res, 400, { error: "bad json" });
      }
    });
    return;
  }

  if (url.pathname === "/healthz") return send(res, 200, { ok: true });

  // Logout for Basic Auth: answering 401 to the browser's saved login makes it forget it.
  // If a login box pops up here, pressing Cancel shows this page.
  // Each logout click uses a fresh ?t=. First valid login seen for that t -> 401 (forget it).
  // A login typed into the box afterwards (same t) is accepted -> back to the dashboard.
  if (url.pathname === "/logout") {
    const sentLogin = !!loginOf(req) && dashAuthOk(req);
    const t = (url.searchParams.get("t") || "").slice(0, 40);
    const now = Date.now();
    for (const [k, exp] of logoutTokens) if (exp < now) logoutTokens.delete(k);
    if (sentLogin && t && logoutTokens.has(t)) {
      res.writeHead(302, { Location: "/", "Cache-Control": "no-store" });
      return res.end();
    }
    if (sentLogin && t && logoutTokens.size < 1000) logoutTokens.set(t, now + 10 * 60 * 1000);
    const page = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ออกจากระบบแล้ว</title>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#1c1420;color:#f1e9ee;font:15px system-ui,'Noto Sans Thai',sans-serif">
<div style="text-align:center;background:#271d2b;border:1px solid #3d2f43;border-radius:14px;padding:28px 36px">
<div style="font-size:40px">🐾</div><h2 style="margin:8px 0">ออกจากระบบแล้ว</h2>
<p style="color:#a596a6;margin:0 0 18px">กดปุ่มด้านล่างเพื่อเข้าสู่ระบบด้วยบัญชีเดิมหรือบัญชีอื่น</p>
<a href="/" style="background:#e8879f;color:#2a1520;padding:9px 18px;border-radius:10px;text-decoration:none;font-weight:700">เข้าสู่ระบบอีกครั้ง</a>
</div></body>`;
    if (sentLogin) {
      res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Office Monitor"', "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return res.end(page);
    }
    return send(res, 200, page, "text/html; charset=utf-8");
  }

  // everything below is the dashboard
  if (!dashAuthOk(req)) {
    res.writeHead(401, { "WWW-Authenticate": 'Basic realm="Office Monitor"' });
    return res.end("auth required");
  }

  if (req.method === "GET" && url.pathname === "/api/machines") {
    const now = Date.now();
    const list = [...machines.values()]
      .map((m) => ({ ...m, online: now - m.lastSeen < OFFLINE_SEC * 1000, agoSec: Math.round((now - m.lastSeen) / 1000) }))
      .sort((a, b) => a.hostname.localeCompare(b.hostname));
    return send(res, 200, list);
  }

  if (req.method === "GET" && url.pathname === "/api/config") {
    return send(res, 200, { seats: seatMap() });
  }

  if (req.method === "GET" && url.pathname === "/api/whoami") {
    const id = identity(req, url.searchParams.get("pc"), url.searchParams.get("k"));
    const m = id.pc ? [...machines.values()].find((x) => x.hostname.toUpperCase() === id.pc) : null;
    return send(res, 200, { ok: id.devOk, pc: id.pc, seat: id.seat, login: id.login, user: m ? m.user : null });
  }

  if (req.method === "GET" && url.pathname === "/api/chat") {
    const now = Date.now();
    const name = (str(url.searchParams.get("name"), 30) || "").trim();
    const id = identity(req, url.searchParams.get("pc"), url.searchParams.get("k"));
    if (name) viewers.set(name, { name, seat: id.seat, member: !!(id.login || id.devOk), lastSeen: now });
    for (const [k, v] of viewers) if (now - v.lastSeen > 15000) viewers.delete(k);
    const since = Number(url.searchParams.get("since")) || 0;
    const messages = since ? chat.filter((m) => m.id > since) : chat.slice(-100);
    const online = [...viewers.values()].map(({ name, seat, member }) => ({ name, seat, member }));
    for (const [k, s] of statuses) if (now - s.since > STATUS_TTL) { statuses.delete(k); saveStatuses(); }
    return send(res, 200, { messages, online, statuses: [...statuses.values()], now });
  }

  if (req.method === "POST" && url.pathname === "/api/status") {
    return readJson(req, 2048, (err, b) => {
      if (err || !b) return send(res, 400, { error: "bad json" });
      const name = (str(b.name, 30) || "").trim();
      const status = String(b.status || "");
      if (!name || (status && !STATUS_LABELS[status])) return send(res, 400, { error: "name and a valid status required" });
      const id = identity(req, b.pc, b.k);
      const key = id.seat ? "s:" + id.seat : "n:" + name;
      const prev = statuses.get(key);
      if (status) statuses.set(key, { key, seat: id.seat, name, status, since: prev && prev.status === status ? prev.since : Date.now() });
      else statuses.delete(key);
      saveStatuses();
      if ((prev ? prev.status : "") !== status) {
        addChat({ name, seat: id.seat, pc: id.pc, member: !!(id.login || id.devOk), sys: true, text: status ? STATUS_LABELS[status] : "✅ กลับมาที่โต๊ะแล้ว" });
      }
      send(res, 200, { ok: true });
    });
  }

  if (req.method === "POST" && url.pathname === "/api/chat") {
    return readJson(req, 4096, (err, b) => {
      if (err || !b) return send(res, 400, { error: "bad json" });
      const name = (str(b.name, 30) || "").trim();
      const text = (str(b.text, 500) || "").trim();
      if (!name || !text) return send(res, 400, { error: "name and text required" });
      const id = identity(req, b.pc, b.k);   // seat comes only from the login or a verified device link
      send(res, 200, addChat({ name, seat: id.seat, pc: id.pc, member: !!(id.login || id.devOk), text }));
    });
  }

  // ---- tasks ----
  if (url.pathname === "/api/tasks" || url.pathname.startsWith("/api/tasks/")) {
    const login = loginOf(req);
    const admin = TASK_ADMINS.includes(login);
    const seats = loginSeats();
    const note = (text) => addChat({ name: login, seat: seats[login] || "", pc: "", member: true, sys: true, text });

    if (req.method === "GET" && url.pathname === "/api/tasks") {
      const people = [...DASH_LOGINS.keys()].map((l) => ({ login: l, seat: seats[l] || "", admin: TASK_ADMINS.includes(l) }));
      return send(res, 200, { tasks, me: login, admin, people, today: thaiToday() });
    }
    if (!login) return send(res, 403, { error: "login with your own account to use tasks" });

    if (req.method === "POST" && url.pathname === "/api/tasks") {
      if (!admin) return send(res, 403, { error: "only " + TASK_ADMINS.join(", ") + " can assign tasks" });
      return readJson(req, 8192, (err, b) => {
        if (err || !b) return send(res, 400, { error: "bad json" });
        const title = (str(b.title, 120) || "").trim();
        const assignee = String(b.assignee || "");
        const due = /^\d{4}-\d{2}-\d{2}$/.test(String(b.due || "")) ? String(b.due) : "";
        if (!title || !DASH_LOGINS.has(assignee)) return send(res, 400, { error: "title and a valid assignee required" });
        const now = Date.now();
        const t = { id: ++taskSeq, title, desc: (str(b.desc, 2000) || "").trim(), assignee, by: login,
                    priority: b.priority === "urgent" ? "urgent" : "normal", due, status: "new", created: now, updated: now, comments: [] };
        tasks.push(t);
        if (tasks.length > 2000) { const i = tasks.findIndex((x) => x.status === "done"); tasks.splice(i < 0 ? 0 : i, 1); }
        saveTasks();
        note(`📋 สั่งงาน "${t.title}" ให้ ${assignee}${due ? ` (ส่ง ${thaiDate(due)})` : ""}${t.priority === "urgent" ? " 🔥 ด่วน" : ""}`);
        send(res, 200, t);
      });
    }

    const m = url.pathname.match(/^\/api\/tasks\/(\d+)\/(accept|submit|close|sendback|reopen|delete|comment)$/);
    if (req.method === "POST" && m) {
      return readJson(req, 4096, (err, b) => {
        b = err || !b ? {} : b;
        const t = tasks.find((x) => x.id === Number(m[1]));
        if (!t) return send(res, 404, { error: "task not found" });
        const act = m[2], mine = t.assignee === login;
        const text = (str(b.text, 1000) || "").trim();
        const move = (to, ok, msg) => {
          if (!ok) return send(res, 409, { error: "not allowed now" });
          t.status = to; t.updated = Date.now();
          if (text) t.comments.push({ by: login, t: Date.now(), text });
          saveTasks(); note(msg); send(res, 200, t);
        };
        if (act === "accept")   return move("doing",  mine && t.status === "new", `🔨 รับงาน "${t.title}"`);
        if (act === "submit")   return move("review", mine && (t.status === "new" || t.status === "doing"), `📤 ส่งงาน "${t.title}" รอตรวจ`);
        if (act === "close")    return move("done",   admin && t.status !== "done", `✅ ปิดงาน "${t.title}" ของ ${t.assignee}`);
        if (act === "sendback") return move("doing",  admin && t.status === "review", `↩️ ส่งงาน "${t.title}" กลับไปแก้${text ? `: ${text}` : ""}`);
        if (act === "reopen")   return move("doing",  admin && t.status === "done", `🔁 เปิดงาน "${t.title}" ใหม่`);
        if (act === "delete") {
          if (!admin) return send(res, 403, { error: "not allowed" });
          tasks.splice(tasks.indexOf(t), 1); saveTasks();
          return send(res, 200, { ok: true });
        }
        // comment
        if (!admin && !mine) return send(res, 403, { error: "not allowed" });
        if (!text) return send(res, 400, { error: "text required" });
        t.comments.push({ by: login, t: Date.now(), text });
        if (t.comments.length > 200) t.comments.shift();
        t.updated = Date.now();
        saveTasks();
        send(res, 200, t);
      });
    }
    return send(res, 404, { error: "not found" });
  }

  if (req.method === "DELETE" && url.pathname.startsWith("/api/machines/")) {
    machines.delete(decodeURIComponent(url.pathname.split("/").pop()));
    return send(res, 200, { ok: true });
  }

  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    return fs.readFile(path.join(__dirname, "public", "index.html"), (err, data) =>
      err ? send(res, 500, "missing index.html", "text/plain") : send(res, 200, data, "text/html; charset=utf-8")
    );
  }

  send(res, 404, { error: "not found" });
});

server.listen(PORT, () => console.log(`Office Monitor listening on :${PORT}`));
