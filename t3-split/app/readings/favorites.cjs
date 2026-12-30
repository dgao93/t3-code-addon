"use strict";
const fs = require("node:fs");
const path = require("node:path");
const paths = require("../paths.cjs");
const { userdata, snapshots, readSnapshot } = require("./files.cjs");

const settingsFile = path.join(userdata, "settings.json");
const favoriteOrderFile = paths.FAVORITE_ORDER;
function readFavoriteOrder(file = favoriteOrderFile) {
  return (readSnapshot(file, Array.isArray) || []).filter(key => typeof key === "string");
}
function saveFavoriteOrder(order) {
  if (!Array.isArray(order)) return;
  const keys = readFavorites().map(favorite => JSON.stringify([favorite.provider, favorite.model]));
  const known = new Set(keys);
  const saved = [...new Set([...order.filter(key => known.has(key)), ...keys])];
  const staged = `${favoriteOrderFile}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(staged, JSON.stringify(saved, null, 2) + "\n");
    fs.renameSync(staged, favoriteOrderFile);
  } catch (error) { try { fs.unlinkSync(staged); } catch {} throw error; }
  snapshots.delete(favoriteOrderFile);
}
let favoritesCache = { file: null, mtime: -1, size: -1, value: [] };
function sanitizeFavorites(list) {
  if (!Array.isArray(list)) return [];
  return list.filter(item => item && typeof item === "object" &&
      typeof item.provider === "string" && item.provider.trim() &&
      typeof item.model === "string" && item.model.trim())
    .map(item => ({ provider: item.provider.trim(), model: item.model.trim() }));
}
function readFavorites(file = settingsFile) {
  let stat;
  try { stat = fs.statSync(file); } catch {
    favoritesCache = { file, mtime: -1, size: -1, value: [] };
    return favoritesCache.value;
  }
  if (favoritesCache.file === file && favoritesCache.mtime === stat.mtimeMs && favoritesCache.size === stat.size) return favoritesCache.value;
  let parsed;
  try { parsed = JSON.parse(fs.readFileSync(file, "utf8")); } catch { return favoritesCache.file === file ? favoritesCache.value : []; }
  favoritesCache = { file, mtime: stat.mtimeMs, size: stat.size, value: sanitizeFavorites(parsed?.favorites) };
  return favoritesCache.value;
}

module.exports = { readFavoriteOrder, saveFavoriteOrder, sanitizeFavorites, readFavorites };
