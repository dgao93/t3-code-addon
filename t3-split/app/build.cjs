"use strict";
const fs = require("node:fs"), vm = require("node:vm"), paths = require("./paths.cjs"), { describe, problem } = require("./manifest.cjs");
const ask = process.argv[2];
function pageText() {
  const page = require("./pagebundle.cjs"), have = fs.readdirSync(paths.PAGE, { recursive: true }).filter((f) => f.endsWith(".js")).map((f) => f.replaceAll("\\", "/").slice(0, -3)), lost = have.filter((f) => !page.ORDER.includes(f));
  if (lost.length) throw Error(`page/${lost[0]}.js is not in ORDER in app/pagebundle.cjs`);
  new vm.Script(page.start("main", 0)); new vm.Script(page.script("sidebar", ""));
}
try {
  if (ask === "--check") { const bad = problem(true); if (!bad) pageText(); console.log(bad || "manifest.json is up to date"); process.exitCode = bad ? 1 : 0; }
  else if (ask === "--line") { const m = /(\w+)\.js:(\d+)/.exec(process.argv[3] || ""); console.log(m && require("./pagebundle.cjs").where(m[1], Number(m[2])) || "not a line of a page file"); }
  else {
    const list = describe(); pageText();
    if (ask === "--files") console.log([...Object.keys(list.files), ...Object.keys(list.tools), "manifest.json"].join("\n"));
    else if (ask) throw Error(`unknown option ${ask}`);
    else {
      const tmp = paths.MANIFEST + ".tmp";
      fs.writeFileSync(tmp, JSON.stringify(list, null, 1) + "\n"); fs.renameSync(tmp, paths.MANIFEST);
      console.log(`manifest.json written: ${Object.keys(list.files).length} program files, ${Object.keys(list.tools).length} installer files`);
    }
  }
} catch (e) { console.error(`Not built: ${e.message}`); process.exitCode = 1; }
