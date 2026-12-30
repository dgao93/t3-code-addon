
part("composer/usage-bar", (use) => ({ api, shared, wants, element, percent, CLAUDE_ICON, GPT_ICON, AG_ICON }) => {
  function clockText(at) {
    const h = at.getHours(), m = at.getMinutes();
    return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h < 12 ? "a" : "p"}`;
  }
  function stampText(ms) {
    const at = new Date(ms);
    const day = new Date(at); day.setHours(0, 0, 0, 0);
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const ahead = Math.round((day - today) / 86400000);
    if (ahead === 0) return `today ${clockText(at)}`;
    if (ahead === 1) return `tomorrow ${clockText(at)}`;
    return `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][at.getDay()]} ${at.getMonth() + 1}/${at.getDate()}, ${clockText(at)}`;
  }
  function usageItem(name, icon, limits) {
    const item = element("span", "t3s-ub-item");
    const mark = element("span", "t3s-ub-icon");
    mark.innerHTML = icon;
    const week = Number.isFinite(limits?.week) ? Math.max(0, Math.min(100, limits.week)) : null;
    const track = element("span", "t3s-ub-track");
    if (week !== null) {
      const fill = element("span", "t3s-ub-fill");
      fill.style.width = `${week}%`;
      if (week >= 90) fill.style.backgroundColor = "#E5534B";
      track.append(fill);
    }
    const fableOn = Number.isFinite(limits?.fable);
    item.append(mark, track, element("span", "t3s-ub-pct", (week === null ? "–" : percent(week)) + (fableOn ? ` / ${percent(limits.fable)}` : limits?.fable === null ? " / –" : "")));
    const tip = [`${name} week ${week === null ? "not known" : percent(week)}`];
    if (fableOn) tip.push(`${limits.second || "Fable"} ${percent(limits.fable)}`);
    if (name === "GPT" && Number.isFinite(limits?.measuredAt)) tip.push(`Read ${stampText(limits.measuredAt)}`);
    if (Number.isFinite(limits?.reset)) { const reset = `Resets ${stampText(limits.reset)}`; item.append(element("span", "t3s-ub-more", reset)); tip.push(reset); }
    item.title = tip.join("\n");
    return item;
  }
  function agUsageItem(limits) {
    const known = Number.isFinite(limits?.week) || Number.isFinite(limits?.fiveHour);
    const item = usageItem("Antigravity", AG_ICON, { week: limits?.week, fable: known ? limits.fiveHour : undefined, reset: limits?.reset });
    if (!Number.isFinite(limits?.measuredAt)) {
      item.title = "Gemini usage: not known. T3 has no reading yet.";
      return item;
    }
    const limitLine = (name, used, at, wasReset) => {
      const since = wasReset === true ? ", counted as reset: a full window has passed since the last read" : Number.isFinite(wasReset) ? `, reset ${stampText(wasReset)}, after the last read` : "";
      return `${name} ${Number.isFinite(used) ? `${percent(used)} used` : "not known"}${since}${Number.isFinite(at) ? `, resets ${stampText(at)}` : ""}`;
    };
    const tip = ["Gemini models in Antigravity:",
      limitLine("Weekly limit", limits.week, limits.weekReset, limits.weekWasReset),
      limitLine("Five-hour limit", limits.fiveHour, limits.fiveReset, limits.fiveWasReset)];
    if (limits.reset !== null && limits.reset !== undefined) tip.push(`"Resets" shows the ${limits.resetKind === "fiveHour" ? "five-hour" : "weekly"} limit, the one closer to running out`);
    const others = [["weekly", limits.others?.week], ["five-hour", limits.others?.fiveHour]].filter(([, used]) => Number.isFinite(used));
    if (others.length) tip.push(`Claude and GPT models in Antigravity: ${others.map(([label, used]) => `${label} ${percent(used)}`).join(", ")} used`);
    tip.push(`Read ${stampText(limits.measuredAt)}`);
    item.title = tip.join("\n");
    return item;
  }
  function otherUsageItem(ai) {
    const all = ai.windows.slice().sort((a, b) => b.minutes - a.minutes), main = all[0];
    const item = usageItem(ai.name, "", { week: main.used, reset: main.reset });
    item.firstElementChild.textContent = ai.name;
    item.title = [ai.name, ...all.map((w) => `${w.label} ${w.used === null ? "not known" : `${percent(w.used)} used`}${w.reset ? `, resets ${stampText(w.reset)}` : ""}`), `Read ${stampText(main.read)}`].join("\n");
    return item;
  }
  let usageSig = null;
  function paintUsageBar(limits) {
    if (api.role !== "main" || !limits) return;
    if (!wants("usageBar")) {
      shared.usageBar?.remove();
      shared.usageBar = null;
      document.documentElement.classList.remove("t3s-ubar-on");
      return;
    }
    if (!shared.usageBar?.isConnected) {
      document.querySelectorAll(".t3s-ubar").forEach((old) => old.remove());
      shared.usageBar = element("div", "t3s-ubar");
      shared.usageBar.setAttribute("role", "group");
      shared.usageBar.setAttribute("aria-label", "Usage");
      document.body.append(shared.usageBar);
      document.documentElement.classList.add("t3s-ubar-on");
      usageSig = null;
    }
    const sig = JSON.stringify([limits.claude, limits.codex, limits.antigravity, limits.more, new Date().toDateString()]);
    if (sig === usageSig) return;
    usageSig = sig;
    const items = [];
    if (limits.claude !== null) items.push(usageItem("Claude", CLAUDE_ICON, limits.claude));
    if (limits.codex !== null) items.push(usageItem("GPT", GPT_ICON, limits.codex));
    if (limits.antigravity !== null) { try { items.push(agUsageItem(limits.antigravity)); } catch (error) { console.error("t3split antigravity usage", error); } }
    for (const ai of limits.more ?? []) { try { items.push(otherUsageItem(ai)); } catch (error) { console.error("t3split usage", error); } }
    if (!items.length) items.push(element("span", "t3s-ub-item", "No usage limits to show"));
    shared.usageBar.replaceChildren(...items);
  }
  return { paintUsageBar };
});
