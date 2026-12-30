"use strict";
const fs = require("node:fs"), path = require("node:path"), vm = require("node:vm"), paths = require("./paths.cjs");
const file = path.join(paths.PAGE, "rules.js");
vm.compileFunction(fs.readFileSync(file, "utf8"), ["part"], { filename: file })((_name, make) => { module.exports = make(); });
