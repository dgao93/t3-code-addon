"use strict";
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const { dbLog } = require("./database.cjs");

const userdata = path.join(os.homedir(), ".t3", "userdata");
const logDir = path.join(userdata, "logs", "provider");
const logs = new Map();

const READ_CHUNK = 256 * 1024, READ_BUDGET = 4 * 1024 * 1024, LINE_MAX = 32 * 1024 * 1024, LOG_IDLE_MS = 10 * 60 * 1000;
let logSweepAt = 0;
function sweepLogs(now) {
  if (now - logSweepAt < 60000) return;
  logSweepAt = now;
  for (const [file, entry] of logs) if (now - (entry.seen || 0) > LOG_IDLE_MS) logs.delete(file);
}
function scanLog(file, marker, merge, initial) {
  let fd;
  const now = Date.now();
  sweepLogs(now);
  try {
    fd = fs.openSync(file, "r");
    const stat = fs.fstatSync(fd);
    let entry = logs.get(file);
    const lastBytes = (at) => { const n = Math.min(64, at); const b = Buffer.alloc(n); if (n) fs.readSync(fd, b, 0, n, at - n); return b; };
    const rewritten = entry && entry.offset === stat.size && entry.mtime !== stat.mtimeMs
      && !(entry.sig && lastBytes(stat.size).equals(entry.sig));
    if (!entry || entry.ino !== stat.ino || entry.offset > stat.size || rewritten) {
      entry = { ino: stat.ino, offset: 0, mtime: stat.mtimeMs, parts: [], partLen: 0, skipping: false, ready: false, value: initial() };
      logs.set(file, entry);
    }
    entry.seen = now;
    const line = (buf) => {
      const text = buf.toString("utf8");
      if (!marker.test(text)) return;
      const start = text.indexOf("{");
      if (start === -1) return;
      let event;
      try { event = JSON.parse(text.slice(start)); } catch { return; }
      merge(entry.value, event, Date.parse(text.slice(1, text.indexOf("]"))));
    };
    const buffer = Buffer.allocUnsafe(Math.min(READ_CHUNK, Math.max(1, stat.size - entry.offset)));
    let budget = READ_BUDGET;
    while (entry.offset < stat.size && budget > 0) {
      const read = fs.readSync(fd, buffer, 0, Math.min(buffer.length, stat.size - entry.offset), entry.offset);
      if (!read) break;
      entry.offset += read;
      budget -= read;
      const chunk = buffer.subarray(0, read);
      let from = 0;
      for (;;) {
        const nl = chunk.indexOf(10, from);
        if (nl === -1) {
          const rest = read - from;
          if (rest && !entry.skipping) {
            if (entry.partLen + rest > LINE_MAX) { entry.parts = []; entry.partLen = 0; entry.skipping = true; }
            else { entry.parts.push(Buffer.from(chunk.subarray(from))); entry.partLen += rest; }
          }
          break;
        }
        if (entry.skipping) entry.skipping = false;
        else if (entry.parts.length) {
          entry.parts.push(chunk.subarray(from, nl));
          const whole = Buffer.concat(entry.parts, entry.partLen + nl - from);
          entry.parts = []; entry.partLen = 0;
          line(whole);
        } else line(chunk.subarray(from, nl));
        from = nl + 1;
      }
    }
    if (entry.offset >= stat.size) entry.ready = true;
    entry.mtime = stat.mtimeMs;
    entry.sig = lastBytes(entry.offset);
    return entry.ready ? entry.value : null;
  } catch {
    const e = logs.get(file);
    return e && e.ready ? e.value : null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

const snapshots = new Map();
function readSnapshot(file, valid) {
  const old = snapshots.get(file);
  try {
    const stat = fs.statSync(file);
    const signature = [stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join(":");
    if (old?.signature === signature) return old.value;
    const value = JSON.parse(fs.readFileSync(file, "utf8"));
    if (!valid(value)) throw Error("Invalid data");
    snapshots.set(file, {signature, value});
    return value;
  } catch (error) {
    if (error.code === "ENOENT") { snapshots.delete(file); return null; }
    if (!old?.warned) dbLog(`Could not read ${path.basename(file)}. Retaining the last good values.`);
    snapshots.set(file, {value:old?.value, warned:true});
    return old?.value;
  }
}

module.exports = { userdata, logDir, scanLog, snapshots, readSnapshot };
