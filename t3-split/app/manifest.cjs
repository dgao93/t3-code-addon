"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), crypto = require("node:crypto"), { wrap } = require("node:module");
const paths = require("./paths.cjs");
const PROGRAM = ["t3-split.cjs", "split-core.cjs", "composer.cjs", "forktree.cjs", "scheduled.cjs", "remove-guard.cjs", "t3db.cjs", "pane-preload.js", "antigravity-icon.txt"];
const TOOLS = ["addon_set.py", "patch_t3.py", "auto_reinstall.py", "nightly_handoff.py", "nightly-handoff.cjs"];
const inside = (dir) => fs.readdirSync(paths.at(dir), { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.c?js$/.test(e.name))
  .map((e) => path.relative(paths.ROOT, path.join(e.parentPath, e.name)).replaceAll("\\", "/")).sort();
const read = (name) => fs.readFileSync(paths.at(name), "utf8");
const checksum = (text) => crypto.createHash("sha256").update(text.replaceAll("\r\n", "\n")).digest("hex");
const parse = (name, text) => { if (/\.c?js$/.test(name)) new vm.Script(name.endsWith(".cjs") ? wrap(text) : text, { filename: name }); };
function describe() {
  const sums = (names) => Object.fromEntries(names.map((n) => { const text = read(n); parse(n, text); return [n, checksum(text)]; }));
  return { files: sums([...PROGRAM, ...inside("app"), ...inside("page")]), tools: sums(TOOLS) };
}
let looked = null;
const few = (bad) => bad.slice(0, 4).join(", ") + (bad.length > 4 ? ` and ${bad.length - 4} more` : "");
function problem(all) {
  let list, files;
  looked = null;
  try { const text = fs.readFileSync(paths.MANIFEST, "utf8"); list = JSON.parse(text); looked = checksum(text); files = Object.entries({ ...list.files, ...(all && list.tools) }); if (!files.length) throw Error("it lists nothing"); }
  catch (e) { return e.code === "ENOENT" ? "manifest.json is missing" : `manifest.json cannot be read (${e.message})`; }
  const bad = [];
  for (const [name, sum] of files) {
    let text;
    try { text = read(name); } catch (e) { bad.push(`${name} ${e.code === "ENOENT" ? "is missing" : `cannot be read (${e.message})`}`); continue; }
    try { parse(name, text); } catch (e) { bad.push(`${name} does not parse (${e.message})`); continue; }
    if (checksum(text) !== sum) bad.push(`${name} is not the file that was built`);
  }
  if (all) {
    const parts = { files: [...PROGRAM, ...inside("app"), ...inside("page")], tools: TOOLS };
    for (const kind in parts) {
      const have = Object.keys(list[kind] || {});
      bad.push(...have.filter((n) => !parts[kind].includes(n)).map((n) => `${n} is on the list and not part of the add-on`), ...parts[kind].filter((n) => !have.includes(n)).map((n) => `${n} is not on the list`));
    }
  }
  return few(bad);
}
module.exports = { describe, problem, checksum, looked: () => looked };
