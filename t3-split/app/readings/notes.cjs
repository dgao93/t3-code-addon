"use strict";
const { dbError, dbOk, statements } = require("./database.cjs");
const { isOn } = require("../settings.cjs");

function isRunning(threadId) {
  if (!threadId) return false;
  try { const q = statements(); if (!q) return null; const on = Boolean(q.running.get(threadId)); dbOk(); return on; } catch (error) { dbError(error); return null; }
}

function hasBackgroundWork(threadId) {
  if (!threadId) return false;
  try { const q = statements(); return q ? Boolean(q.background?.get({ id: threadId })) : null; } catch (error) { dbError(error); return null; }
}

function readyLine(text) {
  const lines = String(text || "").replace(/(```|~~~)[\s\S]*?(?:\1|$)/g, "").replace(/\u2019/g, "'").replace(/\*\*/g, "").split(/\r?\n/);
  const not = lines.find((l) => /\b(?:not|never|\w+n't)\b[^.!?]{0,24}\bready\b[^.!?]{0,12}\bto clear\b|\b(?:\w+n't|do not|should not) clear\b/i.test(l));
  if (not) return { ready: false, why: not.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").trim().slice(0, 200) };
  const said = lines.filter((l) => l.trim()), at = said.findIndex((l) => /^ {0,3}(?:TL;DR:\s*)?Ready to clear\b/.test(l));
  const WORK = "(?:council |re-)?(?:review|reviewer|check|council|helper|test)s?";
  const OPEN_WORK = new RegExp(`\\b${WORK} (?:(?:is|are) )?(?:still )?(?:pending|running|working|under way|unfinished|not (?:done|finished|back))\\b`
    + `|\\b${WORK} (?:isn't|aren't|hasn't|haven't|has not|have not) (?:come )?(?:back|done|finished|ready|returned)\\b`
    + `|\\b${WORK} will (?:be|come|finish)\\b|\\bwait(?:ing)? (?:on|for) (?:[\\w'-]+ ){0,3}${WORK}\\b`, "i");
  const open = at < 0 ? null : said.slice(Math.max(0, at - 1), at + 3).find((l) => OPEN_WORK.test(l.replace(/\b(?:none|neither|no|nothing)\b(?:(?!\b(?:and|but)\b)[^.!?,;:()\u2013\u2014])*/gi, "")));
  if (open) return { ready: false, why: open.trim().slice(0, 200) };
  const ready = lines.some((l) => {
    const open = l.replace(/\b(?:nothing|none|no)\b[^.!?,;:()\u2013\u2014]{0,40}?\b(?:pending|running|waiting)\b(?:(?:, or |, and |, | or | and )(?:pending|running|waiting)\b)*(?!,?\s+(?:except|besides|apart from|other than|but (?:one|a|the))\b)/gi, "");
    const m = /^ {0,3}(?:TL;DR:\s*)?Ready to clear\s*(?:$|([.:!])\s*([^.!?]*))/.exec(open);
    return !!m && !/\b(?:pending|awaiting|(?:check|review|reviewer|council|helper|test)s? will|still (?:running|waiting|working)|(?:is|are) (?:running|waiting))\b/i.test(open) && (m[1] !== ":" || !/\b(?:once|after|until|unless|when|if|but|except|not|no|pending|running|waiting|awaiting|still)\b/i.test(m[2]));
  });
  return { ready, why: "" };
}
const noteReads = new Map();
function readNotes(threadId) {
  if (!threadId || !isOn("notesButtons")) return null;
  try {
    const q = statements();
    if (!q || !q.lastRun || !q.reply || !q.live || !q.waits || !q.background) return null;
    const run = q.lastRun.get(threadId);
    if (!run || q.live.get(threadId) || q.waits.get(threadId) || q.background.get({ id: threadId })) return null;
    const ask = { mode: run.mode, interaction: run.interaction };
    if (["failed", "interrupted", "cancelled"].includes(run.status)) return { run: run.id, ready: false, why: "", ...ask };
    if (run.status !== "completed") return null;
    let kept = noteReads.get(threadId);
    const text = q.reply.get(run.id)?.text ?? "";
    if (!kept || kept.run !== run.id || kept.text !== text) {
      kept = { run: run.id, text, ...readyLine(text) };
      noteReads.delete(threadId); noteReads.set(threadId, kept);
      if (noteReads.size > 200) noteReads.delete(noteReads.keys().next().value);
    }
    const { ready, why } = kept;
    return { run: run.id, ready, why, ...ask };
  } catch (error) { dbError(error); return null; }
}

function startedFresh(threadId, message) {
  try {
    const q = statements();
    const next = q?.after?.get({ id: threadId, message });
    return next ? next.fresh === 1 : null;
  } catch (error) { dbError(error); return null; }
}

module.exports = { isRunning, hasBackgroundWork, readyLine, readNotes, startedFresh };
