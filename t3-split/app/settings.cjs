"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), paths = require("./paths.cjs");
const { snapshots, readSnapshot } = require("./readings/files.cjs");
let options;
{ const file = path.join(paths.PAGE, "options.js"); vm.compileFunction(fs.readFileSync(file, "utf8"), ["part"], { filename: file })((_name, make) => { options = make(); }); }
const plain = (v) => !!v && typeof v === "object" && !Array.isArray(v);
function saved() {
  const good = readSnapshot(paths.SETTINGS, plain);
  if (good || good === null) return good || {};
  try { const m = /"preset"\s*:\s*"(simple|all)"/.exec(fs.readFileSync(paths.SETTINGS, "utf8")); return m ? { preset: m[1] } : {}; } catch { return {}; }
}
function readSettings() {
  const own = saved(), start = own.preset === "simple" ? options.simple : own.preset === "all" ? options.full : {};
  return { ...start, ...own };
}
const isOn = (name) => options.isOn(readSettings(), name);
function saveSettings(change) {
  const good = Object.entries(plain(change) ? change : {}).filter(([name, on]) => name === "preset" ? ["simple", "all"].includes(on) : options.known(name) && typeof on === "boolean");
  if (!good.length) return false;
  try { JSON.parse(fs.readFileSync(paths.SETTINGS, "utf8")); } catch (error) { if (error.code !== "ENOENT") try { fs.copyFileSync(paths.SETTINGS, paths.SETTINGS + ".damaged"); } catch {} }
  const staged = `${paths.SETTINGS}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(staged, JSON.stringify({ ...saved(), ...Object.fromEntries(good) }, null, 1) + "\n");
    fs.renameSync(staged, paths.SETTINGS);
  } catch (error) { try { fs.unlinkSync(staged); } catch {} throw error; }
  snapshots.delete(paths.SETTINGS);
  return true;
}
module.exports = { readSettings, isOn, saveSettings };
