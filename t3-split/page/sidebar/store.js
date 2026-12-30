
part("sidebar/store", () => (given) => {
  const { token, newThreadFn, later, dropTimer, nextFrame } = given;
  const shut = new Set(given.shut || []);
  const CHEV = 12;
  const INDENT = 20;
  const MAX = 6;
  const COLOR = "color-mix(in srgb, var(--sidebar-foreground, currentColor) 30%, var(--sidebar, var(--background)))";
  const home = given.home || [];
  const S = {
    token, newThreadFn, later, dropTimer, nextFrame, shut, CHEV, INDENT, MAX, COLOR,
    stopped: false,
    forks: given.forks || {},
    home, homeIds: new Set(home.map((h) => h.id)), rawHome: home,
    runs: new Set(given.runs || []),
    queueSnapshot: given.queue,
    historyData: given.history,
    workerRows: given.workers,
    hereEnv: given.env,
    hideList: [], hideSent: "",
    nestUnder: new Map(),
    dragging: null,
    renaming: null,
    queueMode: "projects",
    eatClicks: 0,
    clearLanding: null,
    pick: null,
    menuKeys: [], menuAt: 0,
    tip: null,
    homeSig: "",
    ownAt: 0,
    queueById: new Map(),
    idleForks: new Set(),
    nested: new Map(),
    queuePanel: null,
    sidebarViewport: null,
    MORE_LIMIT: 6,
    health: null,
    queueError: false, historyWarning: "", workerWarning: "",
    raf: 0, rafTimer: 0,
  };
  const run = () => { if (S.raf) cancelAnimationFrame(S.raf); clearTimeout(S.rafTimer); S.raf = 0; S.rafTimer = 0; S.layout(); };
  const queue = () => { if (!S.raf && !S.stopped) { S.raf = requestAnimationFrame(run); S.rafTimer = setTimeout(run, 100); } };
  return Object.assign(S, { run, queue });
});
