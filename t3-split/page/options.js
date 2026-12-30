
part("options", () => {
  const GROUPS = [
    ["Usage and context", [
      ["usageBar", "Usage bar along the bottom", "How much of each AI's limit is used, and when it resets", true],
      ["contextBox", "Context box above the typing box", "How full the chat is, and whether it is working. The next two show in it", true],
      ["clearReminder", "Suggest a fresh start when a chat's memory fills up", "Words in the context box from 50% full, and again from 85%", false],
      ["notesButtons", "README and Clear buttons", "They send \"update your readme\" or \"catch me up\" for you. Only for an AI that you told to keep notes in a README, and to end a reply with \"Ready to clear\" once they are saved", false, true],
    ]],
    ["Sidebar tabs", [
      ["tabScheduled", "Scheduled", "Off: scheduled tasks are listed under Projects", true],
      ["tabScratch", "No Project", "Off: chats without a project are listed under Projects", true],
      ["tabArchive", "Archive", "Off: use Settings > Archive in T3", true],
    ]],
    ["Forks", [
      ["hideIdleForks", "Hide forks that have nothing going on", "They come back when they work again. Search still finds them", false],
    ]],
    ["Typing and reading", [
      ["modeMenu", "Permission menu by the typing box", "Also Ctrl+Shift+A", true],
      ["modeCycle", "Shift+Tab steps through the permission modes", "Bypass permissions is one of them. Needs the permission menu", false, true],
      ["slowScroll", "Scroll chats at half speed", "For a touchpad that scrolls too fast", false, true],
      ["fileLinks", "Open file links in their Windows app", "Off: T3 shows the file itself", false],
    ]],
    ["Keys and window", [
      ["newBeside", "Ctrl+N opens the new chat beside the others", "Off: T3's own Ctrl+N, which replaces the chat you are in", true],
      ["favoriteKeys", "Ctrl+1 to Ctrl+9 pick a starred model", "Off: T3's own, which jump to a chat", false],
      ["favoriteHigh", "Those keys also set High effort", "It can use up your limits faster", false, true],
      ["paneKeys", "F1 to F9 jump between chats side by side", "", true],
      ["recentKey", "Ctrl+Tab goes back to the last chat", "", true],
      ["forkKey", "Ctrl+Alt+F forks the chat", "", true],
      ["closeKey", "Ctrl+Shift+Y closes the chat you are in", "Only while chats are side by side", true],
      ["closeMinimizes", "The window's X only minimizes T3", "Ctrl+Q always quits", false],
    ]],
  ];
  const NAMES = GROUPS.flatMap(([, list]) => list.map(([name]) => name));
  const known = (name) => NAMES.includes(name) || /^usage\.[A-Za-z0-9_-]{1,40}$/.test(name);
  const isOn = (options, name) => options?.[name] !== false;
  const all = (on) => Object.fromEntries(GROUPS.flatMap(([, list]) => list.map(([name, , , simple, own]) => [name, simple || on && !own])));
  return { GROUPS, known, isOn, full: { ...all(true), preset: "all" }, simple: { ...all(false), preset: "simple" } };
});
