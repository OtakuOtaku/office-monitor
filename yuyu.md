# yuyu.md — บันทึกการแก้ไข office-monitor

> **อ่านไฟล์นี้ก่อนแก้ไขอะไรทุกครั้ง** และเมื่อแก้เสร็จให้เพิ่มรายการใหม่ไว้ด้านบนสุดของ "ประวัติการแก้ไข"

## โครงสร้างโปรเจกต์

| ไฟล์ | หน้าที่ |
|---|---|
| `server.js` | เว็บเซิร์ฟเวอร์ (Node.js ไม่มี dependency) รับรายงานจาก agent และเสิร์ฟหน้า dashboard รันบน Railway |
| `package.json` | สคริปต์ `npm start` → `node server.js` ต้องใช้ Node 18 ขึ้นไป |
| `public/index.html` | หน้า dashboard แสดงสถานะเครื่อง ดึงข้อมูลจาก `/api/machines` ทุก 5 วินาที |
| `agent/agent.ps1` | สคริปต์ที่รันบนคอมแต่ละเครื่อง ส่ง CPU/RAM/โปรแกรมที่ใช้ ไปที่ `/api/report` |
| `agent/install.ps1` | ติดตั้ง agent เป็น Scheduled Task (ต้องรันแบบ Administrator) |
| `agent/uninstall.ps1` | ถอนการติดตั้ง agent |

ข้อควรรู้:
- ไฟล์ฝั่งเซิร์ฟเวอร์อยู่ที่ **root** ของ repo (ไม่ได้อยู่ในโฟลเดอร์ `server/`)
- ค่าลับ (`AGENT_TOKEN`, `DASH_USER`, `DASH_PASS`) ตั้งเป็น environment variable บน Railway **ห้ามใส่ลงในไฟล์ที่ commit**
- Repo: https://github.com/OtakuOtaku/office-monitor (branch `main`)

## ประวัติการแก้ไข

### 2026-11-30
- เชื่อมโฟลเดอร์ `c:\office-monitor` เข้ากับ git และ GitHub repo
- **แก้บั๊กหน้า dashboard ไม่แสดงเป็นหน้าเว็บ** (`server.js` ฟังก์ชัน `send`): เดิมไฟล์ HTML ที่อ่านด้วย `fs.readFile` เป็น Buffer แล้วถูก `JSON.stringify` ทำให้ได้ JSON แทน HTML เปลี่ยนให้ส่ง Buffer ออกไปตรงๆ (commit `f95ce65`)
- ลบโฟลเดอร์ `server/` ในเครื่องที่ซ้ำกับไฟล์ที่ root
- เพิ่มโฟลเดอร์ `agent/` ขึ้น GitHub
- สร้างไฟล์ `yuyu.md` (ไฟล์นี้) และ `CLAUDE.md`
