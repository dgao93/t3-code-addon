"use strict";
const fs = require("node:fs");
const paths = require("./app/paths.cjs");
const { closeDb, setLog } = require("./app/readings/database.cjs");
const { readContext } = require("./app/readings/context.cjs");
const { readFavoriteOrder, saveFavoriteOrder, sanitizeFavorites, readFavorites } = require("./app/readings/favorites.cjs");
const { readLimits, endAccountRead } = require("./app/readings/limits.cjs");
const { isRunning, hasBackgroundWork, readyLine, readNotes, startedFresh } = require("./app/readings/notes.cjs");

const AG_ICON_URI = (() => {
  try { return fs.readFileSync(paths.ANTIGRAVITY_ICON, "utf8").trim(); } catch (error) {
    console.error("t3split: antigravity-icon.txt missing; the Antigravity logo will be blank", error);
    return "";
  }
})();

function close() {
  closeDb();
  endAccountRead();
}

const mount = require("./app/pagebundle.cjs").part("composer");

const css = `
[data-chat-composer-footer-controls]::after { content: none !important; }
html.t3s-mode-ready [data-chat-composer-footer-controls] [data-composer-shortcut="composer.mode"] { display: none !important; }
.t3s-mode {
  order: 99; height: 26px; padding: 0 6px; margin-right: -2px; border: 0; border-radius: 6px;
  background: transparent; color: #E6E6E6; font: 400 14px "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  cursor: pointer; white-space: nowrap; -webkit-app-region: no-drag;
}
.t3s-mode:hover, .t3s-mode[aria-expanded="true"] { background: #3A3A3A; }
.t3s-fav-flash { animation: t3s-fav-flash 0.8s ease-out; border-radius: 6px; }
@keyframes t3s-fav-flash { from { background-color: color-mix(in srgb, #4C9AFF 32%, transparent); } to { background-color: transparent; } }
[data-t3s-favorite-shortcuts] kbd:not(.t3s-favorite-shortcut) { display: none; }
.t3s-favorite-shortcut {
  flex: none; border-radius: 4px; padding: 0 4px; font: 400 12px/1.25 system-ui, sans-serif;
  background: color-mix(in srgb, var(--foreground) 10%, transparent); color: var(--muted-foreground);
}
[data-t3s-native-favorites] { display: none !important; }
.t3s-favorites { min-height: 0; flex: 1 1 auto; overflow: auto; padding: 3px 6px; }
.t3s-favorite-row {
  position: relative; display: flex; align-items: center; gap: 8px; min-height: 32px;
  padding: 3px 8px; border-radius: 5px; cursor: grab; user-select: none; color: var(--foreground);
  font-size: 14px;
}
.t3s-favorite-row[data-active], .t3s-favorite-row:hover { background: var(--accent); }
.t3s-favorite-row[aria-disabled="true"], .t3s-favorite-row[data-dragging] { opacity: .55; }
.t3s-favorite-row[data-drop]::before { content: ""; position: absolute; inset-inline: 5px; height: 2px; background: #4c9aff; }
.t3s-favorite-row[data-drop="before"]::before { top: 0; }
.t3s-favorite-row[data-drop="after"]::before { bottom: 0; }
.t3s-favorite-icon { display: inline-flex; align-items: center; flex: none; width: 16px; }
.t3s-favorite-icon :is(svg, img, .t3s-ag-icon) { width: 16px; height: 16px; }
.t3s-favorite-name { flex: 1 1 auto; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.t3s-favorite-remove { opacity: 0; padding: 0 3px; color: var(--muted-foreground); cursor: pointer; }
.t3s-favorite-row:hover .t3s-favorite-remove, .t3s-favorite-remove:focus-visible { opacity: 1; }
.t3s-mode-menu {
  position: fixed; z-index: 2147483646; box-sizing: border-box; padding: 8px;
  background: #2B2B2B; border: 1px solid #3D3D3D; border-radius: 14px;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45); color: #E6E6E6; overflow-y: auto;
  font: 400 15px/1.35 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif;
  -webkit-app-region: no-drag;
}
.t3s-mode-head { padding: 6px 12px 8px; color: #9E9E9E; font-size: 14px; font-weight: 600; }
.t3s-mode-item {
  display: grid; grid-template-columns: minmax(0, 1fr) 22px 18px; align-items: center; column-gap: 8px;
  padding: 8px 12px; border-radius: 9px; cursor: pointer;
}
.t3s-mode-item[data-active] { background: #3A3A3A; }
.t3s-mode-item[aria-disabled] { cursor: default; }
.t3s-mode-item[aria-disabled] .t3s-mode-title, .t3s-mode-item[aria-disabled] .t3s-mode-num { color: #6E6E6E; }
.t3s-mode-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.t3s-mode-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.t3s-mode-badge { flex: none; padding: 1px 7px; border-radius: 6px; background: #3D3D3D; color: #BDBDBD; font-size: 12px; font-weight: 600; }
.t3s-mode-desc { margin-top: 1px; color: #9E9E9E; font-size: 13.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.t3s-mode-check { color: #4C9AFF; font-size: 18px; text-align: center; }
.t3s-mode-num { color: #9E9E9E; font-size: 14px; text-align: right; }
html:not(.dark) .t3s-mode { color: var(--foreground); }
html:not(.dark) .t3s-mode:hover, html:not(.dark) .t3s-mode[aria-expanded="true"], html:not(.dark) .t3s-mode-item[data-active] { background: var(--accent); }
html:not(.dark) .t3s-mode-menu { background: var(--popover); border-color: var(--border); color: var(--popover-foreground); box-shadow: 0 12px 32px rgba(0, 0, 0, 0.18); }
html:not(.dark) .t3s-mode-head, html:not(.dark) .t3s-mode-desc, html:not(.dark) .t3s-mode-num { color: var(--muted-foreground); }
html:not(.dark) .t3s-mode-badge { background: var(--muted); color: var(--muted-foreground); }
html:not(.dark) .t3s-mode-item[aria-disabled] .t3s-mode-title, html:not(.dark) .t3s-mode-item[aria-disabled] .t3s-mode-num { color: color-mix(in srgb, var(--muted-foreground) 60%, transparent); }
.dark [data-chat-composer-form]:has(> .t3s-meter)::before { display: none !important; }
.t3s-meter {
  --t3s-frame: #3FA96B;
  container-type: inline-size;
  box-sizing: border-box;
  margin: 0 0 6px;
  padding: 6px 12px;
  border: 1px solid var(--t3s-frame);
  border-radius: 12px;
  background: var(--background);
  color: var(--foreground);
  box-shadow: none;
  font: 400 13px/1.4 "Segoe UI Variable Text", "Segoe UI", sans-serif;
  font-variant-numeric: tabular-nums;
}
[class*="group/composer-stack"] { box-sizing: border-box; padding-inline: 14px; }
html.t3s-panes-shown [class*="group/composer-stack"] { visibility: hidden !important; }
[data-slot="composer-banner-attachment"]:has([data-t3s-hidden]):not(:has([data-composer-banner-surface]:not([data-t3s-hidden]))) { margin-bottom: 0 !important; }
.chat-composer-lane { position: relative; }
.chat-composer-lane::before {
  content: ""; position: absolute; left: 0; right: 16px; top: -28px; bottom: 0; z-index: 0; pointer-events: none;
  background: linear-gradient(to bottom, transparent, var(--background) 28px);
}
html.dark [data-slot="composer-host"][data-slot], html.dark [data-slot="composer-host"][data-slot]:focus-within { box-shadow: none !important; }
.dark .t3s-meter { background: color-mix(in srgb, var(--foreground) 5.6%, var(--background)); box-shadow: none; }
.t3s-meter[data-waiting] { --t3s-frame: #D9B43A; }
@keyframes t3s-ask-pulse { 0%, 100% { border-color: var(--t3s-frame); } 50% { border-color: color-mix(in srgb, var(--t3s-frame) 15%, transparent); } }
.t3s-meter[data-asking] { animation: t3s-ask-pulse 1.6s ease-in-out infinite; }
.t3s-meter[data-busy],
[data-chat-composer-form]:has(button:is([aria-label="Stop generation"], [aria-label="Stopping"]):not(.t3s-stop)) > .t3s-meter,
html.t3s-panes-shown .t3s-meter { animation: none !important; }
@media (prefers-reduced-motion: reduce) { .t3s-meter[data-asking] { animation: none; } }
.t3s-meter[data-busy],
[data-chat-composer-form]:has(button:is([aria-label="Stop generation"], [aria-label="Stopping"]):not(.t3s-stop)):not(:has([data-pending-user-input-dismiss], [data-pending-user-input-toggle])) > .t3s-meter { --t3s-frame: #E5534B; }
.t3s-meter-grid {
  display: flex;
  align-items: center;
  min-height: 24px;
  column-gap: 22px;
  white-space: nowrap;
  overflow: hidden;
}
.t3s-meter-item { display: inline-flex; align-items: center; gap: 7px; flex-shrink: 0; cursor: default; }
.t3s-meter-grid strong { font-weight: 400; }
.t3s-provider { display: inline-flex; align-items: center; color: var(--foreground); }
.t3s-provider svg, .t3s-ag-icon { width: 13px; height: 13px; }
.t3s-ag-icon { display: inline-block; background: url("${AG_ICON_URI}") center / contain no-repeat; }
.t3s-context { display: inline-flex; align-items: center; gap: 7px; }
.t3s-context > strong { min-width: 3ch; }
.t3s-context-label, .t3s-last-context { color: var(--muted-foreground); }
.t3s-last-context { font-size: 11px; }
.t3s-context-track { position: relative; display: inline-block; width: 72px; height: 5px; background: #575757; border-radius: 3px; }
.t3s-context-fill { display: block; height: 100%; border-radius: inherit; }
.t3s-context-tick { position: absolute; top: -1px; height: 7px; width: 1px; background: #919191; }
.t3s-clear { color: #E19A2B; font-size: 0.92em; }
.t3s-clear-now { color: #E5534B; font-weight: 600; }
.t3s-clear-short { display: none; }
.t3s-meter[data-notes] .t3s-clear { display: none; }
.t3s-notes { display: inline-flex; align-items: center; gap: 8px; margin-left: auto; flex-shrink: 0; }
.t3s-notes-mark { color: #3FA96B; }
.t3s-notes-go {
  height: 22px; padding: 0 9px; border: 1px solid color-mix(in srgb, var(--foreground) 22%, transparent); border-radius: 6px;
  background: color-mix(in srgb, var(--foreground) 8%, transparent); color: var(--foreground); font: inherit; line-height: 1;
  white-space: nowrap; cursor: pointer; -webkit-app-region: no-drag;
}
.t3s-notes-go[data-urgent] { border-color: #E5534B; color: #E5534B; }
.t3s-notes-go:hover:not(:disabled) { background: color-mix(in srgb, var(--foreground) 18%, transparent); }
.t3s-notes-go:focus-visible { outline: 2px solid #4C9AFF; outline-offset: 1px; }
.t3s-notes-go:disabled { opacity: .6; cursor: default; }
@container (max-width: 820px) {
  .t3s-clear-full { display: none; }
  .t3s-clear-short { display: inline; }
}
@container (max-width: 670px) {
  .t3s-meter-grid { column-gap: 16px; }
  .t3s-context-label { display: none; }
  .t3s-context-track { width: 40px; }
}
@layer theme { html.t3s-ubar-on [data-slot="sidebar-wrapper"] { height: calc(100dvh - 26px) !important; min-height: 0 !important; } }
html.t3s-ubar-on [data-slot="sidebar-container"] { height: auto !important; bottom: 26px !important; }
.t3s-ubar {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; height: 26px; box-sizing: border-box;
  display: flex; align-items: center; gap: 28px; padding: 0 14px; overflow: hidden; white-space: nowrap;
  background: var(--background); color: var(--muted-foreground);
  border-top: 1px solid color-mix(in srgb, currentColor 14%, transparent);
  font: 400 12px/1 "Segoe UI Variable Text", "Segoe UI", system-ui, sans-serif; font-variant-numeric: tabular-nums;
  -webkit-app-region: no-drag; user-select: none;
}
.dark .t3s-ubar { background: color-mix(in srgb, var(--foreground) 1%, var(--background)); }
.t3s-ub-item { display: inline-flex; align-items: center; gap: 8px; cursor: default; }
.t3s-ub-icon { display: inline-flex; color: var(--foreground); }
.t3s-ub-track { position: relative; display: inline-block; width: 48px; height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--foreground) 22%, transparent); overflow: hidden; }
.t3s-ub-fill { display: block; height: 100%; border-radius: inherit; background: color-mix(in srgb, var(--foreground) 82%, transparent); }
.t3s-ub-pct { color: var(--foreground); min-width: 3ch; }
.t3s-ub-more { margin-left: 6px; }
@container (max-width: 445px) {
  .t3s-meter-grid { column-gap: 10px; font-size: 11px; }
  .t3s-meter-item, .t3s-context { gap: 4px; }
  .t3s-context-track { width: clamp(16px, 7cqw, 28px); }
}
@container (max-width: 285px) {
  .t3s-last-context { display: none; }
  .t3s-meter-grid { column-gap: 6px; font-size: 10px; }
  .t3s-context-track { display: none; }
}
@container (max-width: 520px) { .t3s-meter[data-notes] .t3s-meter-grid:not([data-one]) .t3s-context-track { display: none; } }
.t3s-meter-grid[data-one] > .t3s-meter-item, .t3s-meter-grid[data-one] .t3s-context { flex: 1 1 0; min-width: 0; }
.t3s-meter-grid[data-one] .t3s-context-track { display: inline-block; flex: 1 1 0; width: auto; min-width: 0; height: 8px; border-radius: 4px; overflow: hidden; }
.t3s-meter-grid[data-one] .t3s-context-tick { top: 0; height: 100%; }
html:not(.dark) .t3s-context-track { background: #D4D4D4; }
.t3s-meter-grid[data-one] .t3s-provider { flex: none; }
.t3s-meter-grid[data-one] :is(.t3s-provider svg, .t3s-ag-icon) { width: 15px; height: 15px; }
@container (max-width: 230px) { .t3s-notes { gap: 5px; } .t3s-notes-word { display: none; } .t3s-notes-go { padding: 0 6px; } }
[data-chat-composer-form] button:is([aria-label="Stop generation"], [aria-label="Stopping"]) {
  -webkit-app-region: no-drag;
  pointer-events: auto;
}
.dark.t3s-thin [data-chat-composer-form] button:is([aria-label="Stop generation"], [aria-label="Stopping"]) {
  color: #EFEFEF !important;
  background: transparent !important;
  box-shadow: none !important;
}
.dark.t3s-thin [data-chat-composer-form] button[aria-label="Stop generation"]:hover { background: #3A3A3A !important; }
.t3s-stop {
  align-self: center;
  justify-self: end;
  z-index: 2;
  display: inline-grid;
  place-items: center;
  width: 30px;
  height: 30px;
  border-radius: 50%;
  margin: 0 8px 0 0;
  grid-row: 1;
  grid-column: 5;
}
[data-chat-composer-surface]:has(> .t3s-stop[data-corner]) { position: relative; }
[data-chat-composer-surface]:has(> .t3s-stop[data-corner]:not([hidden])) [contenteditable="true"] { padding-right: 36px; }
.t3s-stop[data-corner] { position: absolute; top: 6px; right: 6px; margin: 0; background: var(--background); }
.t3s-stop::before { content: ""; width: 10px; height: 10px; border-radius: 2px; background: currentColor; }
html.t3s-switching-chat [data-chat-composer-form] button:is([aria-label="Stop generation"],[aria-label="Stopping"]){visibility:hidden !important;pointer-events:none !important}
.t3s-stop[hidden],
[data-chat-composer-form]:has(button:is([aria-label="Stop generation"], [aria-label="Stopping"]):not(.t3s-stop)) .t3s-stop { display: none !important; }
.dark [data-chat-composer-form]:not(:has(button:is([aria-label="Stop generation"], [aria-label="Stopping"]):not(.t3s-stop))) [data-chat-composer-surface]:has(> .t3s-stop:not([hidden])) {
  grid-template-columns: auto minmax(0, 1fr) auto auto auto !important;
}
`;

module.exports = { css, mount, readContext, readLimits, readFavorites, readFavoriteOrder, sanitizeFavorites, saveFavoriteOrder, isRunning, hasBackgroundWork, readNotes, readyLine, startedFresh, close, setLog };
