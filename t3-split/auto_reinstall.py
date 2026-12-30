import ctypes, datetime as dt, json, os, pathlib, subprocess, sys, time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import patch_t3 as P
import addon_set as S

STATE = HERE / "auto-reinstall.json"
ADDON = HERE
OFF_FILE = HERE / "auto-reinstall.off"
LOCK = HERE / "auto-reinstall.lock"
WATCH_LOCK = HERE / "exit-watch.lock"
UPDATE_LOCK = HERE.parent / "t3-addon-updater" / "update.lock"
LOG = HERE / "restart.log"
PATCH_STATE = HERE / "state.json"
PY = pathlib.Path(sys.executable).with_name("python.exe")
if not PY.exists():
    PY = pathlib.Path(sys.executable)
UPDATER = P.UPDATER
STARTED = HERE / "started.json"
LAUNCHES = (HERE / "launch.old.log", HERE / "launch.log")
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
USAGE = """Puts the add-on back after a T3 update. Runs once a minute from its scheduled task.

  auto_reinstall.py               the minute check
  auto_reinstall.py --watch-exit  wait until T3 is closed, then put a finished build in; never restarts T3
  auto_reinstall.py --dry-run     say what it would do now, and change nothing"""
CONFIRM_SECONDS = 300
ROLLBACK_TRIES = 3
FAILED_STARTS = 2
QUIT_STARTS = 4



def now():
    return dt.datetime.now()


def log(msg, state=None):
    if state is not None:
        if state.get("last_msg") == msg:
            return
        state["last_msg"] = msg
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(f"{now():%Y-%m-%d %H:%M:%S} auto reinstall: {msg}\n")


def log_failure(msg):
    try:
        with open(LOG, "rb") as f:
            f.seek(max(0, f.seek(0, 2) - 4096))
            last = f.read().decode("utf-8", "replace").rstrip().rsplit("\n", 1)[-1]
    except OSError:
        last = ""
    if not last.rstrip().endswith("auto reinstall: " + msg):
        log(msg)


load = P.read_json


def save(state):
    P.write_json(STATE, state)


_lock = None


try_lock = P.try_lock


def take_lock():
    global _lock
    _lock = try_lock(LOCK)
    return _lock is not None


def drop_lock():
    global _lock
    if _lock is not None:
        _lock.close()
        _lock = None


def arm_exit_watch():
    probe = try_lock(WATCH_LOCK)
    if probe is None:
        return
    probe.close()
    try:
        subprocess.Popen([sys.executable, '-I', '-B', str(HERE / 'auto_reinstall.py'), '--watch-exit'],
                         cwd=HERE, creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP,
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    except OSError as error:
        log(f'exit watch unavailable; keeping minute check: {error}')


def wait_for_exit(pid):
    import _winapi
    handle = _winapi.OpenProcess(_winapi.SYNCHRONIZE, False, pid)
    try:
        if any(found == pid and path and pathlib.Path(path) != P.EXE for found, name, path in P._snapshot()):
            return False
        log(f'exit watch armed for T3 pid {pid}')
        return _winapi.WaitForSingleObject(handle, _winapi.INFINITE) == _winapi.WAIT_OBJECT_0
    finally:
        _winapi.CloseHandle(handle)


def install_after_exit(target, mains):
    log('exit watch: checking staged install after T3 quit')
    deadline = time.monotonic() + 8
    why = None
    while time.monotonic() < deadline:
        try:
            snapshot = P._snapshot(paths=False, parents=True)
            if P.main_pids(snapshot, mains):
                return
            if not any(name.lower().startswith('t3 code') for pid, name, parent in snapshot):
                if check(exit_target=target) is not None:
                    return
        except (OSError, P.Held) as error:
            why = error
        finally:
            drop_lock()
        time.sleep(0.1)
    log('exit watch: waiting for the lock or remaining T3 processes took over eight seconds'
        + (f' ({why})' if why else ''))
    return "pending"


def installed(rel, pstate):
    return bool(pstate.get('patched') and P.release() == rel and P.digest(P.ASAR) == pstate['patched']
                and P.current_build(P.ASAR))


def updater_open():
    if not UPDATE_LOCK.exists():
        return False
    probe = try_lock(UPDATE_LOCK)
    if probe is not None:
        probe.close()
    return probe is None


def report_install(target, pending=False):
    if updater_open():
        log('exit watch: "Update T3 add-on" is open, so nothing is asked')
        return
    if OFF_FILE.exists() or P.release() not in (target[0], None) or P.update_busy():
        return
    try:
        pstate, built = load(PATCH_STATE), load(STATE).get('built')
        done = installed(target[0], pstate)
    except (OSError, P.Held) as error:
        log(f'exit watch: {error}')
        pstate, built, done = {}, None, False
    if done:
        log('exit watch: verified installed mod; ready to open T3')
        if P.t3_closed():
            answer = ctypes.windll.user32.MessageBoxW(None, f'The T3 add-on is back in and checked. Open {P.EXE.stem} now?',
                                                     'T3 add-on installed', 0x40044)
            if answer == 6 and not updater_open() and not P.update_busy() and installed(target[0], pstate) and P.t3_closed():
                subprocess.Popen([str(P.EXE)], cwd=P.EXE.parent)
        return
    if switched_off(load(STATE), pstate, target[0]):
        return
    if P.t3_running() and built == target:
        arm_exit_watch()
        message = 'T3 opened again before the add-on was back in. Quit T3 with Ctrl+Q and wait for the next message.'
    elif pending:
        message = 'T3 is still closing or another installer is busy. The next automatic check will try again.'
    else:
        message = f'The add-on could not be put back in T3. T3 itself works. Open "Set up T3 add-on" again, in the folder the add-on came in. Details: {LOG}'
    log('exit watch: ' + message)
    ctypes.windll.user32.MessageBoxW(None, message, 'T3 add-on not installed', 0x40030)


def watch_exit():
    guard = try_lock(WATCH_LOCK)
    if guard is None:
        return 0
    with guard:
        target = load(STATE).get('built')
        if not target or OFF_FILE.exists():
            return 0
        deadline = time.monotonic() + 8
        while (mains := P.t3_pids()) is None or len(mains) > 1:
            if time.monotonic() >= deadline:
                return 0
            time.sleep(0.1)
        if mains:
            try:
                if not wait_for_exit(next(iter(mains))):
                    return 0
            except OSError:
                if not P.t3_closed():
                    raise
        pending = install_after_exit(target, mains) == "pending"
    report_install(target, pending)
    return 0



def program_status(path):
    try:
        with open(path, "rb") as f:
            if not P._whole(f, os.fstat(f.fileno()).st_size):
                return "cut"
            f.seek(0)
            return "in" if P._scan(f, [P.MARKER])[0] else "off"
    except FileNotFoundError:
        return "missing"
    except Exception:
        return "unreadable"


installer_process = P.installer_process
processes = P.processes
update_installing = P.update_installing


def read_started(path=None, archive=None, launched=(), own=None):
    d = P.read_json(path or STARTED)
    if archive and "archive" in d and d["archive"] != archive and not (d["archive"] is None and d.get("pid") in launched):
        return None
    if own and d.get("set") and d["set"] != own:
        return None
    try:
        at = dt.datetime.fromisoformat(str(d["at"]).replace("Z", "+00:00"))
        if at.tzinfo is None:
            at = at.astimezone()
        return (d.get("pid"), at.timestamp())
    except Exception:
        return None


def read_launches(archive, since, paths=None):
    starts, quits = [], {}
    for path in paths or LAUNCHES:
        try:
            lines = pathlib.Path(path).read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            continue
        for line in lines:
            try:
                d = json.loads(line)
                at = dt.datetime.fromisoformat(str(d["at"]).replace("Z", "+00:00")).timestamp()
                if at <= since or not isinstance(d.get("pid"), int):
                    continue
                if d.get("secondary") is True:
                    quits[d["pid"]] = "secondary"
                elif d.get("refused"):
                    quits.setdefault(d["pid"], "refused")
                elif d.get("quit") and quits.get(d["pid"]) not in ("secondary", "refused"):
                    quits[d["pid"]] = "quit"
                elif d.get("willQuit") and d["pid"] not in quits:
                    quits[d["pid"]] = "willquit"
                elif d.get("archive") == archive:
                    starts.append((d["pid"], at))
            except Exception:
                continue
    return starts, quits


def failed_starts(launches, started, alive, quits=None):
    if alive is None:
        return [], []
    quits = quits or {}
    gone = {pid for pid, _at in launches if pid not in alive and not (started and started[0] == pid)}
    return sorted(p for p in gone if quits.get(p, "refused") == "refused"), sorted(p for p in gone if quits.get(p) in ("quit", "willquit"))


def track_unrecorded(rec, launches, alive, now_ts):
    if alive is None:
        return 0
    have = {pid for pid, _at in launches}
    un = {int(k): v for k, v in (rec.get("unrecorded") or {}).items()}
    vanished = 0
    for pid in list(un):
        if pid in have:
            un.pop(pid)
        elif pid not in alive:
            un.pop(pid)
            vanished += 1
    for pid in alive:
        if pid not in have and pid not in un:
            un[pid] = now_ts
    rec["unrecorded"] = {str(k): v for k, v in un.items()}
    return vanished


def follow_install(rec, started, running, now_ts, launches=(), alive=None, quits=None):
    if started and started[1] > rec.get("since", 0):
        return "confirmed"
    if rec.get("failed"):
        return "rollback" if running is False else "wait-close"
    crashed, quit_early = failed_starts(launches, started, alive, quits)
    crashes = len(crashed) + rec.get("closes", 0)
    if crashes >= FAILED_STARTS or crashes + len(quit_early) >= QUIT_STARTS:
        return "failed"
    if alive is not None:
        if any(pid in alive and now_ts - at >= CONFIRM_SECONDS for pid, at in launches):
            return "failed"
        if any(int(pid) in alive and now_ts - first >= CONFIRM_SECONDS
               for pid, first in (rec.get("unrecorded") or {}).items()):
            return "failed"
    return "wait-start"


def decide(status, mod_off, rel, tried, installing, running, built):
    if status == "in":
        return "done"
    if status in ("cut", "missing", "unreadable"):
        return "wait-file"
    if mod_off:
        return "mod-off"
    if not rel:
        return "no-release"
    if tried:
        return "tried"
    if installing:
        return "wait-update"
    if running is None:
        return "wait-proc"
    if not running:
        return "patch-closed"
    if not built:
        return "build"
    return "wait-close"



def run_patch(args=(), timeout=1200):
    try:
        r = subprocess.run([str(PY), str(HERE / "patch_t3.py"), *args], capture_output=True, text=True,
                           timeout=timeout, creationflags=NO_WINDOW)
        return r.returncode
    except Exception:
        return -1


def patch_log_tail():
    try:
        return P.LOG.read_text(encoding="utf-8").strip().splitlines()[-1][17:]
    except Exception:
        return "(patch.log unreadable)"


def install_release(rec):
    if rec.get("rel"):
        return rec["rel"]
    if P.archive_id() != rec_archive(rec):
        return None
    sha = P.digest(P.ASAR)
    if not sha or P.archive_id() != rec_archive(rec):
        return None
    entry = P.read_json(P.ORIGINALS).get(sha)
    rel = entry.get("release") if isinstance(entry, dict) else None
    if not rel:
        ps = load(PATCH_STATE)
        rel = ps.get("release") if ps.get("patched") == sha else None
    if rel:
        rec["rel"] = rel
    return rel or None


def rec_archive(rec):
    if rec.get("archive"):
        return rec["archive"]
    sig = rec.get("sig") or [None, None]
    return f"{sig[0]}/{sig[1]}"


def watch(state, rec, sig, dry=False):
    record = S.read(ADDON)
    new = S.pending(ADDON, record)
    if rec and rec.get("set") and rec["set"] != new:
        rec = {k: rec.get(k) for k in ("sig", "archive", "since", "rel")} if rec.get("program") else None
    if new and not (rec and rec.get("set")):
        rec = {"sig": sig, "archive": f"{sig[0]}/{sig[1]}", "since": max(S.when(record["at"]), rec["since"] if rec else 0),
               "rel": P.release(), "set": new, "label": record.get("label"), "program": bool(rec)}
        if state.get("bad_set") == new:
            rec["failed"] = True
        elif not dry:
            log(f"version {rec['label'] or new[:12]} of the add-on's files went in; waiting for the next full T3 start to "
                "report a working add-on", state)
        state["own_try"] = new
    if rec:
        state["unconfirmed"] = rec
    else:
        state.pop("unconfirmed", None)
    return rec


def put_set_back(state, record, why):
    if busy := P.update_busy():
        log(f"T3 is closed; the add-on's files from before go back once a T3 update is done ({busy})", state)
        return False
    if not P.take_lock():
        return False
    try:
        if not P.t3_closed():
            return False
        save(state)
        try:
            S.put_back(ADDON, record)
        finally:
            state.clear()
            state.update(load(STATE))
    except S.Lost as e:
        S.write(ADDON, {**record, "lost": True})
        log(f"STOPPED: {why}, but {e}, so the version before cannot go back. Run the installer of a good version", state)
        return False
    except OSError as e:
        log(f"the add-on's files from before could not all be put back yet ({e}); tried again next minute", state)
        return False
    finally:
        P.drop_lock()
    log(f"PROBLEM: {why}. T3 was closed, so the add-on's files from before are back and checked. That version does not go in "
        "again by itself", state)
    return True


def settle_cut_install(state, record):
    why = f"an install of the add-on's files ({record.get('label') or 'no name'}) was cut short"
    if P.t3_running() is False:
        return put_set_back(state, record, why)
    log(f"PROBLEM: {why}. The version before goes back the next time T3 is closed", state)
    return False


def switched_off(state, pstate, rel):
    lifting = pstate.get("off_release") and state.get("lift") and state["lift"] == S.pending(ADDON, S.read(ADDON))
    return P.mod_off(pstate, rel) and not lifting


def own_try(state, pstate, rel, sig):
    new = S.pending(ADDON, S.read(ADDON))
    if not new or state.get("own_try") == new:
        return False
    ran = False
    if pstate.get("off_release") and P.mod_off(pstate, rel):
        ran, code = True, run_patch(["--on"])
        if code in (12, 14, -1):
            return ran
        if code == 11:
            state["lift"], state["built"] = new, [rel, sig]
        log(f"a newer version of the add-on's files is in, so the add-on is tried again on T3 {rel} (patch_t3.py --on: exit "
            f"{code})", state)
    state["own_try"] = new
    state.get("tries", {}).pop(rel, None)
    return ran


def ended(pid, at):
    pids = P.t3_pids()
    if pids is None:
        return False
    return pid not in pids or (P.started_at(pid) or 0) > at


def note_parts(state):
    try:
        d = P.read_json(STARTED)
    except P.Held:
        return False
    parts, key = d.get("parts"), f"{d.get('pid')} {d.get('at')}"
    bad = [f"{name} ({why})" if why else name for name, why in parts.items() if why is not True] if isinstance(parts, dict) else []
    if not bad or state.get("parts_said") == key:
        return False
    open_ = d.get("waiting") or []
    if open_ and not ended(d.get("pid"), (read_started() or (0, 0))[1]):
        return False
    state["parts_said"] = key
    log(f"PROBLEM: T3 started with the add-on, but not all of it: {', '.join(bad)}. Nothing is put back for this"
        + (f". T3 ended before these had answered, so nothing is known of them: {', '.join(map(str, open_))}" if open_ else ""))
    return True


def started_well(record):
    if record.get("lost") and S.unproven(ADDON, record):
        started = read_started(archive=P.archive_id())
        if started and started[1] > S.when(record["at"]) and P.read_json(STARTED).get("set") == record["set"]:
            S.confirm(ADDON, record)
            log(f"T3 started with the add-on's files {record.get('label') or record['set'][:12]} after all: they are confirmed")
            return S.read(ADDON)
    return record


def follow(state, rec, dry):
    rel = rec.get("rel")
    since = rec.get("since", 0)
    what = f"the add-on's files {rec.get('label') or rec['set'][:12]}" if rec.get("set") else f"the new program file for {rel}"
    old = "the add-on's files from before" if rec.get("set") else "the original"
    launches, quits0 = read_launches(rec_archive(rec), since)
    mine, ever = {pid for pid, _at in launches}, {pid for pid, _at in read_launches(rec_archive(rec), 0)[0]}
    alive = P.t3_pids(ever | set(quits0))
    running = P.t3_running()
    def open_before(pid):
        born = P.started_at(pid)
        return pid not in mine and (born <= since if born is not None else pid in ever)
    if alive:
        alive = {pid for pid in alive if not open_before(pid)}
    started = read_started(archive=rec_archive(rec), launched=mine, own=rec.get("set"))
    if started and open_before(started[0]):
        started = None
    other = None if started else read_started(archive=rec_archive(rec), launched=mine)
    if other and (other[1] <= since or open_before(other[0])):
        other = None
    if other:
        launches = [start for start in launches if start[0] != other[0]]
    _, quits = read_launches(rec_archive(rec), since)
    t = time.time()
    unnamed = read_started()
    if unnamed and (started or other or unnamed[1] <= since or open_before(unnamed[0]) or P.read_json(STARTED).get("archive", "") is not None):
        unnamed = None
    if unnamed and not dry:
        log(f"PROBLEM: T3 process {unnamed[0]} started with the add-on, but could not name its program file "
            f"({P.read_json(STARTED).get('archiveError') or 'no reason given'}), so {what} still waits for a start that can", state)
    if other and not dry:
        log(f"T3 process {other[0]} started with another version of the add-on's files, so {what} still wait for a start of "
            "their own", state)
    seen = launches + [start for start in (unnamed, other) if start]
    if dry:
        probe = json.loads(json.dumps(rec))
        track_unrecorded(probe, seen, alive, t)
        act = follow_install(probe, started, running, t, launches, alive, quits)
        crashed, quit_early = failed_starts(launches, started, alive, quits)
        print(f"{what} not yet confirmed by a T3 start (in since "
              f"{dt.datetime.fromtimestamp(since):%Y-%m-%d %H:%M:%S}); T3 running: {running}; "
              f"starts: {len(launches)}, crashed: {len(crashed)}, quit before answering: {len(quit_early)}, "
              f"unrecorded processes gone: {rec.get('closes', 0)}; failed: {bool(rec.get('failed'))}")
        if act == "rollback" and not rec.get("set") and not install_release(probe):
            act = "wait-release"
        print(f"decision: {act}")
        return 0
    vanished = track_unrecorded(rec, seen, alive, t)
    if vanished:
        rec["closes"] = rec.get("closes", 0) + vanished
        log(f"{vanished} T3 process(es) with {what} ended without a launch record or a "
            "working start (the add-on's loader never ran)", state)
    act = follow_install(rec, started, running, t, launches, alive, quits)
    crashed, quit_early = failed_starts(launches, started, alive, quits)
    gone = crashed + quit_early
    new = [pid for pid in gone if pid not in rec.get("failed_pids", [])]
    if new and act != "confirmed":
        rec["failed_pids"] = sorted(set(rec.get("failed_pids", [])) | set(new))
        log(f"T3 start(s) with {what} ended without the add-on reporting a working start "
            f"(process {', '.join(map(str, new))}); crashed: {len(crashed) + rec.get('closes', 0)} of "
            f"{FAILED_STARTS}, with quick quits: {len(gone) + rec.get('closes', 0)} of {QUIT_STARTS}, before the "
            f"{old[4:]} go{'' if rec.get('set') else 'es'} back", state)
    if act == "confirmed":
        if rec.get("set"):
            S.confirm(ADDON, S.read(ADDON))
        state.pop("unconfirmed", None)
        state.pop("bad_set", None)
        log(f"T3 started with the mod at {dt.datetime.fromtimestamp(started[1]):%H:%M:%S} (started.json, pid "
            f"{started[0]}): {what} {'are' if rec.get('set') else 'is'} confirmed", state)
    elif act == "wait-start":
        if running is True and alive and not other and not rec.get("seen_running"):
            rec["seen_running"] = t
            log(f"T3 is running with {what}; waiting up to {CONFIRM_SECONDS // 60} minutes for "
                "it to report a working start", state)
        elif running is False:
            rec.pop("seen_running", None)
    if act == "failed":
        rec["failed"] = True
        if rec.get("set"):
            state["bad_set"] = rec["set"]
        log(f"PROBLEM: {what} never reported a working start (no new started.json after "
            f"{FAILED_STARTS} crashed starts, {QUIT_STARTS} short starts, or {CONFIRM_SECONDS // 60} minutes running). {old[0].upper() + old[1:]} "
            f"go{'' if rec.get('set') else 'es'} back the next time T3 is closed; T3 is not closed or restarted for it", state)
        if running is False:
            act = "rollback"
    if act == "rollback" and rec.get("set"):
        if not put_set_back(state, S.read(ADDON), f"{what} never reported a working start") and S.read(ADDON).get("lost"):
            state["unconfirmed"] = {**{k: rec.get(k) for k in ("sig", "archive", "rel")}, "since": since, "failed": True}
    elif act == "rollback" and not install_release(rec):
        if not rec.get("release_wait_logged"):
            rec["release_wait_logged"] = True
            log("T3 is closed, but the T3 release this install was made for is not known yet; the original goes back "
                "once it is read", state)
        act = "wait-release"
    elif act == "rollback":
        rel = rec["rel"]
        why = P.update_busy()
        if why:
            log(f"T3 is closed; the original goes back once a T3 update is done ({why})", state)
        else:
            code = run_patch(["--rollback", "--expect-archive", rec_archive(rec), "--expect-release", rel])
            tries = state.setdefault("tries", {})
            if code == 10:
                state.pop("unconfirmed", None)
                tries[rel] = {"at": f"{now():%Y-%m-%d %H:%M}", "result": "rolled back: T3 never reported a working start"}
                log(f"T3 is closed: original put back for {rel} (patch_t3.py --rollback: {patch_log_tail()}). T3 runs "
                    "as shipped from its next start; no more tries for this release", state)
            elif code == 15:
                state.pop("unconfirmed", None)
                log(f"the rollback for {rel} was dropped: the program file or T3's release changed since "
                    f"({patch_log_tail()})", state)
            elif code in (11, 12, 14, -1):
                log(f"T3 is closed, but the rollback could not run yet (patch_t3.py exit {code}); tried again next "
                    "minute", state)
            else:
                rec["rollback_tries"] = rec.get("rollback_tries", 0) + 1
                if rec["rollback_tries"] >= ROLLBACK_TRIES:
                    state.pop("unconfirmed", None)
                    tries[rel] = {"at": f"{now():%Y-%m-%d %H:%M}", "result": f"rollback failed, exit {code}"}
                    log(f"STOPPED: putting the original back failed {ROLLBACK_TRIES} times (exit {code}: "
                        f"{patch_log_tail()}); needs a look by hand (patch_t3.py --off with T3 closed, or reinstall T3)",
                        state)
                else:
                    log(f"putting the original back failed (exit {code}: {patch_log_tail()}); tried again at the next "
                        "check while T3 is closed", state)
    save(state)
    return 0


def program_file():
    try:
        st = P.ASAR.stat()
    except OSError:
        return None, None
    return st, [st.st_mtime_ns, st.st_size]


def check(dry=False, exit_target=None):
    if OFF_FILE.exists():
        if dry:
            print("auto-reinstall.off exists: switched off, nothing checked")
        return 0
    if not dry and not take_lock():
        if exit_target is not None:
            return None
        return 0
    state = load(STATE)
    if not dry and note_parts(state):
        save(state)
    record = S.read(ADDON)
    if not dry:
        record = started_well(record)
    if S.cut_short(record) and not record.get("lost"):
        if dry:
            print("an install of the add-on's files was cut short; the version before goes back while T3 is closed")
            return 0
        settled = settle_cut_install(state, record)
        save(state)
        if not settled:
            return 0
    st, sig = program_file()
    rec = state.get("unconfirmed")
    if exit_target is not None and (rec or state.get('built') != exit_target
                                    or not sig or exit_target != [P.release(), sig]):
        return 0
    if rec and sig is None:
        if dry:
            print("program file missing or unreadable; pending install kept")
        else:
            log("T3's program file is missing or could not be read; the pending install is kept, checked again next "
                "minute", state)
            save(state)
        return 0
    if rec and rec.get("sig") != sig:
        if not dry:
            state.pop("unconfirmed", None)
            log(f"the program file changed; no longer waiting for T3 to confirm the install for {rec.get('rel')}",
                state)
            save(state)
        rec = None
    if sig and state.get("seen") == sig and state.get("seen_status") == "in":
        had, rec = rec, watch(state, rec, sig, dry)
        if rec:
            return follow(state, rec, dry)
        if had and not dry:
            save(state)
        if dry:
            print("program file unchanged since the last check found the mod in: nothing to do")
        return 0
    status = program_status(P.ASAR)
    rel = P.release()
    tries = state.setdefault("tries", {})
    if status == "off" and not dry and exit_target is None and own_try(state, load(PATCH_STATE), rel, sig):
        (st, sig), status, rel = program_file(), program_status(P.ASAR), P.release()
    mod_off = switched_off(state, load(PATCH_STATE), rel)
    lift = (["--on"],) if state.get("lift") and not mod_off else ()
    running = P.t3_running()
    installing = P.update_busy() if status == "off" else None
    built = state.get("built") == [rel, sig]
    action = decide(status, mod_off, rel, rel in tries, installing, running, built)
    if exit_target is not None and (action != 'patch-closed' or not built or OFF_FILE.exists()):
        return 0
    if dry:
        print(f"program file: {status}; T3 release {rel}; T3 running: {running}; mod switched off: {mod_off}")
        print(f"tried this release before: {tries.get(rel)}; update installing: {installing}; built: {built}")
        print(f"decision: {action}")
        return 0

    if action == "done":
        if state.get("seen_status") != "in":
            log(f"the mod is in T3's program file ({rel})", state)
        if st and state.get("seen") != sig:
            state["unconfirmed"] = {"sig": sig, "archive": f"{sig[0]}/{sig[1]}", "since": st.st_mtime, "rel": rel}
            if not rel:
                install_release(state["unconfirmed"])
            launched = {pid for pid, _at in read_launches(rec_archive(state["unconfirmed"]), st.st_mtime)[0]}
            started = read_started(archive=rec_archive(state["unconfirmed"]), launched=launched)
            if started and started[1] > st.st_mtime:
                state.pop("unconfirmed", None)
            else:
                log(f"the mod went in for {rel}; waiting for the next T3 start to report a working add-on", state)
        state.update(seen=sig, seen_status="in")
        watch(state, state.get("unconfirmed"), sig)
        state.pop("built", None)
        state.pop("lift", None)
    elif action == "wait-file":
        log(f"T3's program file is {status}; left alone, checked again each minute", state)
    elif action == "mod-off":
        log("the mod was switched off with patch_t3.py --off; nothing to do", state)
    elif action == "no-release":
        log("T3's release could not be read; nothing done", state)
    elif action == "tried":
        pass
    elif action == "wait-update":
        log(f"T3 {rel} is not patched; waiting: {installing}", state)
    elif action == "wait-proc":
        log(f"T3 {rel} is not patched; whether T3 runs could not be told, so nothing is done; checked again next "
            "minute", state)
    elif action == "patch-closed":
        tries[rel] = {"at": f"{now():%Y-%m-%d %H:%M}", "result": "patching while T3 is closed"}
        save(state)
        code = run_patch(*lift)
        tries[rel]["result"] = f"patch_t3.py exit {code}"
        log(f"T3 {rel} is closed and not patched; patch_t3.py exit {code}: {patch_log_tail()}", state)
        if code in (11, 12, 14, -1):
            tries.pop(rel, None)
            if code == 11:
                state["built"] = [rel, sig]
            elif exit_target is not None:
                save(state)
                return None
    elif action == "build":
        log(f"T3 {rel} is not patched; building the mod for it while T3 runs", state)
        code = run_patch(*lift)
        if code == 11:
            state["built"] = [rel, sig]
            log(f"built for T3 {rel}; it goes in the next time T3 is quit", state)
        elif code in (12, 14, -1):
            log(f"patch_t3.py busy, waiting for an update or did not run (exit {code}); trying again next minute", state)
        elif code == 10:
            log("the mod was switched off with patch_t3.py --off; nothing to do", state)
        elif code == 0:
            tries[rel] = {"at": f"{now():%Y-%m-%d %H:%M}", "result": "patch_t3.py put the mod in (T3 closed meanwhile)"}
            log(f"T3 closed meanwhile; patch_t3.py put the mod in for {rel}", state)
        else:
            tries[rel] = {"at": f"{now():%Y-%m-%d %H:%M}", "result": f"build failed, exit {code}"}
            log(f"STOPPED: the mod could not be built for T3 {rel} (exit {code}: {patch_log_tail()}). T3 keeps "
                "running without the mod; no more tries for this release", state)
    elif action == "wait-close":
        log(f"built for T3 {rel}; it goes in the next time T3 is quit, no restart", state)
    save(state)
    if action in ('wait-close', 'build') and state.get('built') == [rel, sig]:
        arm_exit_watch()
    return 0


if __name__ == "__main__":
    a = sys.argv[1:]
    if a == ["--dry-run"]:
        sys.exit(check(dry=True))
    if a and a != ['--watch-exit']:
        print(USAGE)
        sys.exit(2)
    try:
        sys.exit(watch_exit() if a else check())
    except Exception as e:
        try:
            log_failure(f"error: {e!r}")
        except Exception:
            pass
        sys.exit(1)
