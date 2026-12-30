"use strict";

const { spawn } = require("node:child_process");
const path = require("node:path");

module.exports = function armNightly(updater, python) {
  const info = updater.downloadedUpdateHelper?.downloadedFileInfo;
  if (process.platform !== "win32" || !info || info.isAdminRightsRequired || !updater.installerPath || updater.quitAndInstallCalled) return false;
  return new Promise((resolve) => {
    const child = spawn(python, ["-I", "-B", path.join(__dirname, "nightly_handoff.py"),
      String(process.pid), process.execPath, updater.installerPath, "armed"], {
      cwd: __dirname, windowsHide: true, detached: true, stdio: ["pipe", "pipe", "ignore"]
    });
    let finished = false;
    const finish = (ready) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      child.stdin.destroy();
      child.stdout.destroy();
      child.unref();
      resolve(ready);
    };
    const timer = setTimeout(() => finish(false), 3000);
    child.once("error", () => finish(false));
    child.once("exit", () => finish(false));
    child.stdin.on("error", () => finish(false));
    child.stdout.on("error", () => finish(false));
    const expected = ["ready", "armed"];
    let text = "";
    child.stdout.on("data", (chunk) => {
      text += chunk;
      for (let end; !finished && (end = text.indexOf("\n")) >= 0; text = text.slice(end + 1)) {
        if (text.slice(0, end).trim() !== expected.shift()) return finish(false);
        if (!expected.length) return finish(true);
        child.stdin.end("go\n", (error) => { if (error) finish(false); });
      }
    });
  });
};
