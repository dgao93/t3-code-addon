"use strict";
const t3db = require("../../t3db.cjs");

module.exports = (core) => {
  const { state } = core;

  const ORIGIN = "t3code://app";
  const isOurUrl = (url) => {
    try { const u = new URL(String(url || "")); return u.protocol === "t3code:" && u.hostname === "app" && !u.port && !u.username && !u.password; } catch { return false; }
  };
  const RECENT_RE = /^#\/[0-9a-f-]{36}\/[^/?#]+$/i;
  const chatKey = (hash) => { const m = /^#\/([0-9a-f-]{36})\/([^/?]+)/i.exec(String(hash || "")); try { return m ? `${m[1].toLowerCase()}:${decodeURIComponent(m[2])}` : null; } catch { return null; } };
  const localChatId = (hash) => { const k = chatKey(hash); return k && k.slice(0, 36) === t3db.localEnv() ? k.slice(37) : null; };

  function hashOf(wc) {
    try { const u = wc.getURL(); const i = u.indexOf("#"); return i < 0 ? "#/" : u.slice(i); } catch { return "#/"; }
  }
  function currentEnv() {
    const m = /^#\/([0-9a-f-]{36})\//i.exec(hashOf(state.win.webContents));
    return m ? m[1] : null;
  }
  function routeFor(key) {
    if (!key) return null;
    const k = String(key).trim();
    const m = /^([0-9a-f-]{36}):(.+)$/i.exec(k);
    if (m) return `#/${m[1]}/${encodeURIComponent(m[2])}`;
    const env = currentEnv();
    return env ? `#/${env}/${encodeURIComponent(k)}` : null;
  }
  const isChatRoute = (hash) => /^#\/([0-9a-f-]{36}\/[^/]+|draft\/[^/]+)\/?$/i.test(String(hash || "").split("?", 1)[0]);
  const FULL_PAGES = ["new", "settings", "usage", "issues", "pull-requests", "workflows", "welcome", "pair", "connect", "connect-agent", "approve-agent", "guest"];
  const FULL_PAGE_RE = new RegExp(`^#/(?:${FULL_PAGES.join("|")})(?:[/?]|$)`, "i");
  const isFullPage = (hash) => FULL_PAGE_RE.test(String(hash || ""));
  const isLinkPage = (hash) => /^#\/new(?:[/?]|$)/i.test(String(hash || ""));
  const chatIdOf = (hash) => { const m = /^#\/[0-9a-f-]{36}\/([^/?]+)/i.exec(hash || ""); try { return m ? decodeURIComponent(m[1]) : null; } catch { return m[1]; } };
  function recentRoute(hash) {
    const route = String(hash || "").split("?", 1)[0].replace(/\/+$/, "");
    return RECENT_RE.test(route) ? route : null;
  }
  function sameChat(a, b) {
    const route = recentRoute(a);
    return a === b || (!!route && route === recentRoute(b));
  }

  return { ORIGIN, isOurUrl, RECENT_RE, chatKey, localChatId, hashOf, routeFor, isChatRoute, isFullPage, isLinkPage, chatIdOf,
    recentRoute, sameChat };
};
