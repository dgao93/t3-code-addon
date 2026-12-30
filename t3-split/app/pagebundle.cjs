"use strict";
const fs = require("node:fs"), path = require("node:path");
const paths = require("./paths.cjs");
const ORDER = ["rules", "options", "kernel", "t3", "remove-guard", "scheduled",
  "composer/common", "composer/usage-bar", "composer/mode-menu", "composer/restore", "composer/favorites-list",
  "composer/draft-guard", "composer/favorite-switch", "composer/stop", "composer/notes", "composer/meter",
  "composer/scroll", "composer/paste",
  "frame/file-links", "frame/drag", "frame/touched", "frame/clicks", "frame/rename", "frame/reports", "frame/notices",
  "frame/viewer", "frame/pane",
  "composer", "frame", "shell",
  "sidebar/store", "sidebar/rows", "sidebar/records", "sidebar/viewport", "sidebar/archive", "sidebar/tips",
  "sidebar/menus", "sidebar/status", "sidebar/tabs", "sidebar/workers", "sidebar/order", "sidebar/settled",
  "sidebar/undo", "sidebar/actions", "sidebar/sections", "sidebar/plus", "sidebar/drafts", "sidebar/clicks",
  "sidebar/moves", "sidebar/drag", "sidebar/restore", "sidebar/tree", "sidebar/settings",
  "sidebar"];
const SCRIPTS = { renderer: ["shell", "composer", "scheduled", "remove-guard"], sidebar: ["sidebar", "t3"] };
const HEAD = `const makers = {}, made = {}, part = (name, make) => { makers[name] = make; };
const use = (name) => { if (!(name in made)) { if (!makers[name]) throw new Error("no page part named " + name); made[name] = makers[name](use); } return made[name]; };
`;
const files = new Map(ORDER.map((name) => [name, `// ===== page/${name}.js =====\n${fs.readFileSync(path.join(paths.PAGE, name + ".js"), "utf8").replaceAll("\r\n", "\n")}`]));
const uses = (text) => [...text.matchAll(/\buse\("([^"]+)"\)/g)].map((m) => m[1]);
function needed(names) {
  const all = new Set();
  (function add(list) { for (const name of list) if (!all.has(name)) { if (!files.has(name)) throw new Error(`no page part named ${name}`); all.add(name); add(uses(files.get(name))); } })(names);
  return ORDER.filter((name) => all.has(name));
}
const joined = (names) => HEAD + needed(names).map((name) => files.get(name)).join("");
const heads = new Map(Object.entries(SCRIPTS).map(([name, first]) => [name, `(function ${name}() {\n${joined(first)}`]));
function script(name, body) {
  for (const part of uses(body)) if (!needed(SCRIPTS[name]).includes(part)) throw new Error(`the ${name} text does not hold the part ${part}`);
  return `${heads.get(name)}${body}\n})()\n//# sourceURL=t3-split/${name}.js`;
}
const start = (role, gen) => script("renderer", `return use("shell")(${JSON.stringify(role)}, use("composer"), use("scheduled"), use("remove-guard"), ${JSON.stringify(gen)});`);
const part = (name) => { const text = `(() => {\n${joined([name])}return use(${JSON.stringify(name)});\n})()`; return { toString: () => text }; };
function where(name, n) {
  let at = 1 + HEAD.split("\n").length;
  for (const file of needed(SCRIPTS[name] || [])) { const lines = files.get(file).split("\n").length - 1; if (n > at && n < at + lines) return `page/${file}.js:${n - at}`; at += lines; }
  return null;
}
module.exports = { ORDER, SCRIPTS, start, script, part, where };
