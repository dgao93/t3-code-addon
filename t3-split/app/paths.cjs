"use strict";
const path = require("node:path");
const ROOT = path.join(__dirname, ".."), at = (name) => path.join(ROOT, name);
module.exports = {
  ROOT, at,
  LOADER: at("t3-split.cjs"),
  MANIFEST: at("manifest.json"),
  PAGE: at("page"),
  PANE_PRELOAD: at("pane-preload.js"),
  ANTIGRAVITY_ICON: at("antigravity-icon.txt"),
  PANES: at("panes.json"),
  HELD_TYPING: at("held-typing.json"),
  STARTED: at("started.json"),
  FAVORITE_ORDER: at("favorite-order.json"),
  FOLDED: at("forktree.json"),
  SETTINGS: at("addon-settings.json"),
  HIDDEN_PROJECTS: at("hidden-projects.json"),
  owns: (stack) => String(stack).includes(ROOT + path.sep),
};
