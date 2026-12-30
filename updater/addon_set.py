import argparse, datetime as dt, hashlib, json, os, pathlib, re, shutil, sys, time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import patch_t3 as P

RECORD, LOADER, LIST, PANES = "installed.json", "t3-split.cjs", "manifest.json", "panes.json"
WATCH = "auto-reinstall.json"
LOCKS = ("auto-reinstall.lock", "patch.lock")
FIRST, LAST = ("addon_set.py", "patch_t3.py", "auto_reinstall.py", LOADER), (LIST,)
NAME = re.compile(r"[\w-][\w.-]*(/[\w-][\w.-]*)*\.(cjs|js|py|ps1|txt)")
NOT_OURS = {"python.txt"}
CODE = re.compile(r"\.c?js$")
STARTING = 180


class Refused(Exception):
    pass


class Lost(Exception):
    pass



def digest(file):
    return P.patiently(lambda: P.digest(file), 8)


def plain_sum(file):
    return hashlib.sha256(file.read_bytes().replace(b"\r\n", b"\n")).hexdigest()


def identity(folder):
    try:
        return P.patiently(lambda: plain_sum(folder / LIST))
    except FileNotFoundError:
        return None


def copy(source, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    data = P.patiently(source.read_bytes, 8)
    with open(dest, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())


def move(source, dest):
    dest.parent.mkdir(parents=True, exist_ok=True)
    P.patiently(lambda: os.replace(source, dest), 8)


def drop_empty(folders):
    for folder in sorted(folders, key=lambda f: len(f.parts), reverse=True):
        try:
            folder.rmdir()
        except OSError:
            pass


def stamp():
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def when(text):
    return dt.datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp()


def note(live, message):
    try:
        with open(live / "restart.log", "a", encoding="utf-8") as f:
            f.write(f"{dt.datetime.now():%Y-%m-%d %H:%M:%S} add-on files: {message}\n")
    except OSError:
        pass


def take_locks(live, seconds):
    held, deadline = [], time.monotonic() + seconds
    for name in LOCKS:
        while (lock := P.try_lock(live / name)) is None:
            if time.monotonic() >= deadline:
                for one in held:
                    one.close()
                raise Refused(f"another installer run is at work ({name}). Try again in a few minutes")
            time.sleep(0.5)
        held.append(lock)
    return held



def read(live):
    return P.read_json(live / RECORD)


def write(live, record):
    P.write_json(live / RECORD, record)


def read_for_install(live):
    try:
        return read(live)
    except P.Held:
        try:
            json.loads(P.patiently(lambda: (live / RECORD).read_text(encoding="utf-8")))
        except ValueError:
            return {"done": False}
        raise


def cut_short(record):
    return record.get("done") is False


def unproven(live, record):
    if not record.get("set") or cut_short(record) or record.get("confirmed") and not record.get("lost"):
        return None
    return record["set"] if identity(live) == record["set"] else None


def pending(live, record):
    return None if record.get("lost") else unproven(live, record)


def confirm(live, record):
    write(live, {**{k: v for k, v in record.items() if k != "lost"}, "confirmed": True})



def finished(live):
    said = []
    try:
        said.append(json.loads((live / "started.json").read_text(encoding="utf-8")))
    except (OSError, ValueError):
        pass
    for name in ("launch.old.log", "launch.log"):
        try:
            lines = (live / name).read_text(encoding="utf-8", errors="replace").splitlines()
        except OSError:
            continue
        for line in lines:
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if isinstance(d, dict) and (d.get("loaded") or d.get("refused") or d.get("secondary")):
                said.append(d)
    out = {}
    for d in said:
        try:
            out[d["pid"]] = max(when(d["at"]), out.get(d["pid"], 0))
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
    return out


def still_starting(live):
    if not (live / LOADER).exists():
        return []
    mains = P.main_pids(P._snapshot(paths=False, parents=True))
    if not mains:
        return []
    done = finished(live)
    return [pid for pid in mains if (born := P.started_at(pid)) is None or done.get(pid, 0) < born]


def wait_started(live, say):
    deadline, unread, said = time.monotonic() + STARTING, 0, False
    while True:
        try:
            pids = still_starting(live)
            if not pids:
                return
            if all(time.time() - (P.started_at(pid) or time.time()) > STARTING for pid in pids):
                deadline = 0
        except OSError as e:
            unread += 1
            if unread >= 10:
                raise Refused(f"whether T3 is starting could not be told ({e})") from e
        if time.monotonic() >= deadline:
            raise Refused("T3 is open, and it cannot be told whether it has finished starting. Quit T3 with Ctrl+Q and run this again")
        if not said:
            said = True
            say("Waiting until T3 has finished starting.")
        time.sleep(1)



def staged(source, stage):
    try:
        listed = json.loads((source / LIST).read_text(encoding="utf-8"))
        sums = {**listed["files"], **listed["tools"]}
    except (OSError, ValueError, KeyError, TypeError) as e:
        raise Refused(f"the source's manifest.json cannot be read ({e})") from e
    if LOADER not in sums:
        raise Refused("the source's manifest.json does not name the add-on's loader")
    for name in sums:
        if not NAME.fullmatch(name) or name in NOT_OURS:
            raise Refused(f"the source names a file that is not one of its own: {name}")
    for name in [*sums, LIST]:
        try:
            copy(source / name, stage / name)
        except FileNotFoundError as e:
            raise Refused(f"manifest.json does not match the source's files: {name} is missing") from e
        if name != LIST and plain_sum(stage / name) != sums[name]:
            raise Refused(f"manifest.json does not match the source's files: {name}. Run node app/build.cjs there, and commit it")
    middle = sorted((n for n in sums if n not in FIRST), key=lambda n: (not n.startswith(("app/", "page/")), n))
    return [*(n for n in FIRST if n in sums), *middle, *LAST]


def retired(live, names):
    return [n for d in ("app", "page") if (live / d).is_dir() for f in sorted((live / d).rglob("*"))
            if f.is_file() and CODE.search(f.name) and (n := f.relative_to(live).as_posix()) not in names]


def own_folder(parent, name, end=""):
    parent.mkdir(parents=True, exist_ok=True)
    name = f"{dt.datetime.now():%Y-%m-%d %H%M%S} {name}"
    for n in range(1, 1000):
        try:
            (folder := parent / f"{name}{f' {n}' if n > 1 else ''}{end}").mkdir()
            return folder
        except FileExistsError:
            continue
    raise Refused(f"no folder could be made in {parent}")


class Change:
    def __init__(self, name, have, was, new):
        self.name, self.have, self.was, self.new = name, have, was, new


def plan(live, stage, names, record):
    order = [*names[:-len(LAST)], *retired(live, names), *LAST]
    new = {n: digest(stage / n) for n in names}
    chained = bool(record.get("backup")) and (cut_short(record) or not record.get("confirmed"))
    good, keep = ({f["name"]: f["was"] for f in record["files"]}, live / record["backup"]) if chained else ({}, None)
    out = []
    for name in [*order, *(n for n in good if n not in order)]:
        have = digest(live / name)
        out.append(Change(name, have, good.get(name, have), new.get(name) if name in order else have))
    if any(c.was and c.have != c.was and digest(keep / c.name) != c.was for c in out):
        return [Change(c.name, c.have, c.have, c.new) for c in out], False, {}
    if chained:
        return out, True, record.get("before") or {}
    return out, not cut_short(record), {k: record[k] for k in ("set", "label", "at", "confirmed") if k in record}


def undo(live, stage, keep, todo, made, record):
    stuck = []
    for c in reversed(todo):
        file = live / c.name
        try:
            if digest(file) == c.have:
                continue
            if c.have is None:
                move(file, stage / "undone" / c.name)
            else:
                copy((keep if c.have == c.was else keep / "unfinished") / c.name, stage / "back" / c.name)
                move(stage / "back" / c.name, file)
            if digest(file) != c.have:
                raise OSError("it is not the file that was there")
        except OSError as e:
            stuck.append(f"{c.name} ({e})")
    drop_empty(made)
    if not stuck:
        try:
            write(live, record) if record else (live / RECORD).unlink(missing_ok=True)
        except OSError as e:
            stuck.append(f"{RECORD} ({e})")
    return stuck


def install(source, live, label="", new=False, again=False, lock_seconds=60, say=print):
    source, live = pathlib.Path(source).resolve(), pathlib.Path(live).resolve()
    locks, todo, made, stage, keep, touched, began = [], [], [], None, None, False, None
    try:
        if not (live / LOADER).is_file() and not new:
            raise Refused(f"{live} is not an installed copy of the add-on")
        if live == source:
            raise Refused("this is the live copy itself. Run the one in the source folder")
        stage = own_folder(live, "install", ".tmp")
        names = staged(source, stage)
        had_loader = (live / LOADER).exists()
        wait_started(live, say)
        locks = take_locks(live, lock_seconds)
        record, this = read_for_install(live), identity(stage)
        if this in record.get("failed", []) and not again:
            raise Refused("this version did not start here before, so the one before it was put back. Install a newer one, "
                          "or add -Again to try this one once more")
        changes, whole, before = plan(live, stage, names, record)
        todo = [c for c in changes if c.have != c.new]
        if not todo and not cut_short(record):
            say(f"Nothing to do: {label or 'this version'} is what is installed.")
            return 0

        keep = own_folder(live / "backup", "before install")
        differs = [c for c in changes if not c.have == c.was == c.new]
        for c in differs:
            if c.was:
                copy((live if c.have == c.was else live / record["backup"]) / c.name, keep / c.name)
                if digest(keep / c.name) != c.was:
                    raise Refused(f"the backup of {c.name} is not the same as the file")
        for c in todo:
            if c.have and c.have != c.was:
                copy(live / c.name, keep / "unfinished" / c.name)
        if (live / PANES).exists():
            copy(live / PANES, keep / "panes before install.json")
        made = {d for n in names for d in (live / n).parents if live in d.parents and not d.exists()}

        entry = {"set": this, "label": label, "at": stamp(), "done": False,
                 "backup": f"backup/{keep.name}" if whole else None,
                 "files": [{"name": c.name, "was": c.was, "new": c.new} for c in differs],
                 "before": before, "failed": [s for s in record.get("failed", []) if s != this]}
        began, touched = time.time(), True
        write(live, entry)

        def put(c):
            if c.new:
                move(stage / c.name, live / c.name)
            else:
                move(live / c.name, stage / "retired" / c.name)
        for c in todo:
            if c.name in FIRST:
                put(c)
        if had_loader:
            wait_started(live, say)
        for c in todo:
            if c.name not in FIRST:
                put(c)
        for c in changes:
            if digest(live / c.name) != c.new:
                raise Refused(f"{c.name} is not the file that was put there")
        write(live, {**entry, "at": stamp(), "done": True})
        say(f"Installed {label or 'the new version'}: {len(todo)} files changed. It starts with T3's next full start.")
        say(f"What was there before is in {keep}")
        if not whole:
            say("The version before the unfinished install could not be put together again: its copy is damaged.")
        note(live, f"installed {label or this[:12]}, {len(todo)} files changed, backup '{keep.name}'")
        return 0
    except BaseException as e:
        why = "it was stopped" if isinstance(e, KeyboardInterrupt) else str(e) or repr(e)
        if not touched:
            if keep:
                shutil.rmtree(keep, ignore_errors=True)
            say(f"Not installed: {why}. Nothing was changed")
            return 1
        stuck = undo(live, stage, keep, todo, made, record)
        if stuck:
            end = (f"PROBLEM: {why}. {len(stuck)} files could not be put back: {', '.join(stuck)}. They are in {keep}. "
                   "T3 opens without the add-on until this is run again")
        else:
            end = f"Not installed: {why}. Every file is back as it was"
        say(end)
        note(live, end)
        return 3 if stuck else 2
    finally:
        for lock in locks:
            lock.close()
        if stage:
            shutil.rmtree(stage, ignore_errors=True)
        if touched and opened_since(began):
            say("T3 was opened while the files changed, so it may run without the add-on. Close it fully and open it once more.")


def opened_since(began):
    try:
        return any((P.started_at(pid) or 0) >= began for pid in P.main_pids(P._snapshot(paths=False, parents=True)))
    except OSError:
        return False



def fresh_watch(live, state):
    rec = state.get("unconfirmed")
    if rec:
        state["unconfirmed"] = {**{k: rec.get(k) for k in ("sig", "archive", "rel")}, "since": time.time()}
    if state.pop("bad_set", None) or rec:
        P.write_json(live / WATCH, state)


def put_back(live, record, blame=True):
    files, keep = record.get("files") or [], live / (record.get("backup") or "")
    if not files or not record.get("backup") or any(f["name"] == LOADER and not f["was"] for f in files):
        raise Lost("no version before this one is kept")
    for f in files:
        if f["was"] and digest(keep / f["name"]) != f["was"]:
            raise Lost(f"the kept copy of {f['name']} is not whole")
    failed, state = record.get("failed", []), P.read_json(live / WATCH)
    if blame and not cut_short(record):
        failed = [*(s for s in failed if s != record["set"]), record["set"]][-20:]
    write(live, {**record, "done": False, "failed": failed})
    fresh_watch(live, state)
    temp = live / f"back {os.getpid()}.tmp"
    try:
        for f in reversed(files):
            file, now = live / f["name"], digest(live / f["name"])
            if now == f["was"]:
                continue
            if now:
                copy(file, keep / "taken out" / f["name"])
            if f["was"]:
                copy(keep / f["name"], temp / f["name"])
                move(temp / f["name"], file)
            else:
                P.patiently(file.unlink, 8)
        for f in files:
            if digest(live / f["name"]) != f["was"]:
                raise OSError(f"{f['name']} is not the file that was put back")
    finally:
        shutil.rmtree(temp, ignore_errors=True)
    drop_empty({d for f in files if not f["was"] for d in (live / f["name"]).parents if live in d.parents})
    fresh_watch(live, state)
    write(live, {**(record.get("before") or {}), "done": True, "failed": failed})


def back(live, say=print, expect=None, failed=True):
    live = pathlib.Path(live).resolve()
    locks = []
    try:
        if expect is not None and not re.fullmatch("[0-9a-f]{64}", expect):
            raise Refused("--expect needs the whole checksum of a set")
        locks = take_locks(live, 60)
        record = read(live)
        if expect and record.get("set") != expect:
            if not cut_short(record):
                say("Nothing to put back: that version is not installed any more. Nothing was changed")
                return 4
            if (record.get("before") or {}).get("set") == expect:
                raise Lost("no version before this one is kept")
        if not P.t3_closed():
            raise Refused("T3 has to be closed first")
        if busy := P.update_busy():
            raise Refused(f"a T3 update may be installing ({busy})")
        put_back(live, record, failed)
    except (Refused, Lost, P.Held, OSError) as e:
        say(f"Not put back: {e}")
        return 5 if isinstance(e, Lost) else 1
    finally:
        for lock in locks:
            lock.close()
    say("The version before is back. Open T3.")
    note(live, f"the version before was put back {'by hand' if expect is None else f'in place of set {expect[:12]}'}")
    return 0


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("action", choices=("install", "back"))
    ask.add_argument("--from", dest="source")
    ask.add_argument("--live", required=True)
    ask.add_argument("--label", default="")
    ask.add_argument("--new", action="store_true")
    ask.add_argument("--again", action="store_true")
    ask.add_argument("--lock-seconds", type=float, default=60)
    ask.add_argument("--expect")
    ask.add_argument("--not-failed", action="store_true")
    a = ask.parse_args()
    if a.action == "back":
        return back(a.live, expect=a.expect, failed=not a.not_failed)
    if a.expect is not None or a.not_failed:
        ask.error("--expect and --not-failed go only with back")
    if not a.source:
        ask.error("install needs --from")
    return install(a.source, a.live, a.label, a.new, a.again, a.lock_seconds)


if __name__ == "__main__":
    sys.exit(main())
