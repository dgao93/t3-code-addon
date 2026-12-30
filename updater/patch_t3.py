import hashlib, json, os, pathlib, re, shutil, subprocess, sys, time, datetime as dt


def use_folder(folder):
    global HERE, MOD, LOG, STATE, WORK, BACKUP, ORIGINALS, SRC, BUILT, ARCHIVE, LOCK
    HERE = folder
    MOD = HERE / "t3-split.cjs"
    LOG = HERE / "patch.log"
    STATE = HERE / "state.json"
    WORK = HERE / "work"
    BACKUP = HERE / "backup"
    ORIGINALS = BACKUP / "originals.json"
    SRC, BUILT = WORK / "src", WORK / "app.asar.patched"
    ARCHIVE = HERE / "z.Archive" / "backup-asar"
    LOCK = HERE / "patch.lock"


use_folder(pathlib.Path(__file__).resolve().parent)
RES = pathlib.Path(os.environ["LOCALAPPDATA"]) / "Programs" / "t3code" / "resources"
ASAR = RES / "app.asar"
def _find_exe():
    found = []
    try:
        for p in RES.parent.glob("T3 Code*.exe"):
            if not p.name.lower().startswith("uninstall"):
                try:
                    found.append((p.stat().st_mtime, p))
                except OSError:
                    pass
    except OSError:
        pass
    return max(found)[1] if found else RES.parent / "T3 Code (Beta).exe"


EXE = _find_exe()
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
UNPACKED_DIR = RES / "app.asar.unpacked"
UPDATER = pathlib.Path(os.environ["LOCALAPPDATA"]) / "t3code-updater"

BUILD_VERSION = 3
BUILD_TAG = f'globalThis.__t3SplitBuild = {BUILD_VERSION};'
TRUST_OLD = ("return make$62(ipcMain, (event) => map$4(electronWindow.main, (main) => isSome(main) && "
             "main.value.webContents.id === event.sender.id && main.value.webContents.mainFrame === event.senderFrame));")
TRUST_NEW = ("return make$62(ipcMain, (event) => map$4(electronWindow.main, (main) => { const own = isSome(main) && "
             "main.value.webContents.id === event.sender.id && main.value.webContents.mainFrame === event.senderFrame; "
             "const t = globalThis.__t3SplitTrusted; return typeof t === \"function\" ? t(event, own) === true : own; }));")
TRUST_HEAD = re.compile(r"return (make(?:\$\d+)?)\(ipcMain, \(event\) => (map(?:\$\d+)?)\(electronWindow\.main, \(main\) => ")


def trust_forms(src):
    heads = set(TRUST_HEAD.findall(src))
    if len(heads) != 1:
        return None
    make, mapn = heads.pop()
    fill = lambda t: t.replace("make$62", make).replace("map$4", mapn)
    return fill(TRUST_OLD), fill(TRUST_NEW)


BOOT_ANCHOR = 'require("./main.cjs");'
MARKER = b"globalThis.__t3SplitTrusted"
_ANY = object()

RC = {"in": 0, "off": 10, "waiting": 11, "busy": 12, "unreadable": 13, "deferred": 14, "superseded": 15, "older": 16,
      "error": 1}


class Held(RuntimeError):
    def __init__(self, msg, code="deferred"):
        super().__init__(msg)
        self.code = code


def log(msg):
    with open(LOG, "a", encoding="utf-8") as f:
        f.write(f"{dt.datetime.now():%Y-%m-%d %H:%M} {msg}\n")


def digest(p):
    h = hashlib.sha256()
    try:
        with open(p, "rb") as f:
            for chunk in iter(lambda: f.read(8 << 20), b""):
                h.update(chunk)
    except FileNotFoundError:
        return None
    return h.hexdigest()


def patiently(action, quarters=4):
    for _ in range(quarters):
        try:
            return action()
        except PermissionError:
            time.sleep(0.25)
    return action()


def write_json(path, data):
    tmp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    try:
        with open(tmp, "w", encoding="utf-8") as f:
            f.write(json.dumps(data, indent=1))
            f.flush()
            os.fsync(f.fileno())
        patiently(lambda: os.replace(tmp, path))
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass


def read_json(path):
    try:
        data = json.loads(patiently(lambda: path.read_text(encoding="utf-8-sig")))
    except FileNotFoundError:
        return {}
    except (OSError, ValueError) as e:
        raise Held(f"{path.name} could not be read ({e}); nothing done") from e
    if not isinstance(data, dict):
        raise Held(f"{path.name} is not a record; nothing done")
    return data


def load_state():
    return read_json(STATE)


def save_state(s):
    write_json(STATE, s)


def mod_off(state, rel):
    if not state.get("off"):
        return False
    only = state.get("off_release")
    return not (only and rel and only != rel and not only.endswith("/" + rel))


def lift_off(state):
    return any([state.pop(k, None) is not None for k in ("off", "off_release", "undo", "lifts")])


def remember(patched_sha, backup, original_sha, rel):
    BACKUP.mkdir(exist_ok=True)
    m = read_json(ORIGINALS)
    m[patched_sha] = {"backup": str(backup), "sha": original_sha, "release": rel}
    write_json(ORIGINALS, m)


def release():
    try:
        import ctypes
        from ctypes import wintypes
        ver = ctypes.WinDLL("version")
        ver.GetFileVersionInfoSizeW.argtypes = [wintypes.LPCWSTR, ctypes.POINTER(wintypes.DWORD)]
        ver.GetFileVersionInfoW.argtypes = [wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, ctypes.c_void_p]
        ver.VerQueryValueW.argtypes = [ctypes.c_void_p, wintypes.LPCWSTR, ctypes.POINTER(ctypes.c_void_p),
                                       ctypes.POINTER(wintypes.UINT)]
        n = ver.GetFileVersionInfoSizeW(str(EXE), None)
        if not n:
            return None
        buf = ctypes.create_string_buffer(n)
        if not ver.GetFileVersionInfoW(str(EXE), 0, n, buf):
            return None
        ptr, ln = ctypes.c_void_p(), wintypes.UINT()
        if not ver.VerQueryValueW(buf, "\\", ctypes.byref(ptr), ctypes.byref(ln)) or ln.value < 16:
            return None
        info = ctypes.cast(ptr, ctypes.POINTER(ctypes.c_uint32 * 4)).contents
        if info[0] != 0xFEEF04BD:
            return None
        high, low = info[2], info[3]
        key = f"{high >> 16}.{high & 0xFFFF}.{low >> 16}.{low & 0xFFFF}/{EXE.stat().st_size}"
        text = None
        if ver.VerQueryValueW(buf, r"\VarFileInfo\Translation", ctypes.byref(ptr), ctypes.byref(ln)) and ln.value >= 4:
            lang = ctypes.cast(ptr, ctypes.POINTER(ctypes.c_uint16 * 2)).contents
            sub = "\\StringFileInfo\\" + f"{lang[0]:04x}{lang[1]:04x}" + "\\FileVersion"
            if ver.VerQueryValueW(buf, sub, ctypes.byref(ptr), ctypes.byref(ln)) and ln.value:
                text = ctypes.wstring_at(ptr, ln.value).rstrip(chr(0)).strip()
        return f"{key}/{text}" if text else key
    except Exception:
        return None


def npx():
    for p in [pathlib.Path(os.environ.get("ProgramFiles", r"C:\Program Files")) / "nodejs" / "npx.cmd",
              pathlib.Path(os.environ.get("APPDATA", "")) / "npm" / "npx.cmd",
              pathlib.Path(os.environ.get("LOCALAPPDATA", "")) / "Programs" / "nodejs" / "npx.cmd"]:
        if p.exists():
            return str(p)
    return shutil.which("npx") or "npx"


def asar(*args):
    exe = npx()
    env = dict(os.environ)
    node = os.path.join(os.path.dirname(exe), "node.exe") if os.path.isabs(exe) else ""
    node_dir = os.path.dirname(node) if os.path.exists(node) else os.path.dirname(shutil.which("node") or "")
    if node_dir:
        env["PATH"] = node_dir + os.pathsep + env.get("PATH", "")
    r = subprocess.run([exe, "--yes", "@electron/asar@3.2.17", *args], capture_output=True, text=True,
                       timeout=900, creationflags=NO_WINDOW, env=env)
    if r.returncode != 0:
        raise RuntimeError(f"asar {args[0]} failed: {r.stderr[-400:]}")


def t3_running():
    try:
        snapshot = _settled()
        if snapshot:
            return any(name.lower().startswith(NAMED) for pid, name, path in snapshot)
    except OSError:
        return None
    return None


def _settled():
    for n in range(3):
        snap = _snapshot(paths=False, parents=True)
        if not any(name == UNSURE for _pid, name, _parent in snap):
            break
        if n < 2:
            time.sleep(0.1)
    return snap


def t3_closed():
    return t3_running() is False


def installer_process(name, path):
    n = (name or "").lower()
    p = (path or "").lower()
    if n.startswith("t3-code-") and n.endswith(".exe"):
        return True
    if str(UPDATER).lower() in p:
        return True
    if n in ("au_.exe", "un_a.exe") or (n.startswith("uninstall t3 code") and n.endswith(".exe")):
        return True
    return False


def processes():
    return [(name, path) for _pid, name, path in _snapshot()]


def t3_pids(known=()):
    try:
        snap = _settled()
    except Exception:
        return None
    return None if any(name == UNSURE for _pid, name, _parent in snap) else main_pids(snap, known)


def main_pids(snap, known=()):
    t3 = {pid: parent for pid, name, parent in snap if name.lower().startswith(NAMED)}
    known = set(known)
    gone_known = known - {pid for pid, _name, _parent in snap}
    return {pid for pid, parent in t3.items() if parent not in t3 and (parent not in gone_known or pid in known)}


def started_at(pid):
    import ctypes
    k = ctypes.WinDLL("kernel32", use_last_error=True)
    k.OpenProcess.restype = ctypes.c_void_p
    k.CloseHandle.argtypes = [ctypes.c_void_p]
    k.GetProcessTimes.argtypes = [ctypes.c_void_p] + [ctypes.POINTER(ctypes.c_uint64)] * 4
    h = k.OpenProcess(0x1000, False, pid)
    if not h:
        return None
    try:
        t = [ctypes.c_uint64() for _ in range(4)]
        return t[0].value / 1e7 - 11644473600 if k.GetProcessTimes(h, *map(ctypes.byref, t)) else None
    finally:
        k.CloseHandle(h)


NAMED = "t3 code"
UNSURE = "T3 Code, its folder could not be read"


def own_program(path):
    folder = RES.parent
    if os.path.normcase(path).startswith(os.path.normcase(str(folder)) + os.sep):
        return True
    try:
        return os.path.samefile(os.path.dirname(path), folder)
    except OSError:
        return False


def _snapshot(paths=True, parents=False):
    import ctypes
    k = ctypes.WinDLL("kernel32", use_last_error=True)

    class PE(ctypes.Structure):
        _fields_ = [("dwSize", ctypes.c_uint32), ("cntUsage", ctypes.c_uint32), ("th32ProcessID", ctypes.c_uint32),
                    ("th32DefaultHeapID", ctypes.c_size_t), ("th32ModuleID", ctypes.c_uint32),
                    ("cntThreads", ctypes.c_uint32), ("th32ParentProcessID", ctypes.c_uint32),
                    ("pcPriClassBase", ctypes.c_long), ("dwFlags", ctypes.c_uint32), ("szExeFile", ctypes.c_wchar * 260)]
    k.CreateToolhelp32Snapshot.restype = ctypes.c_void_p
    k.OpenProcess.restype = ctypes.c_void_p
    k.Process32FirstW.argtypes = k.Process32NextW.argtypes = [ctypes.c_void_p, ctypes.POINTER(PE)]
    k.QueryFullProcessImageNameW.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.c_wchar_p,
                                             ctypes.POINTER(ctypes.c_uint32)]
    k.CloseHandle.argtypes = [ctypes.c_void_p]
    k.GetExitCodeProcess.argtypes = [ctypes.c_void_p, ctypes.POINTER(ctypes.c_uint32)]
    snap = k.CreateToolhelp32Snapshot(2, 0)
    if not snap or snap == ctypes.c_void_p(-1).value:
        raise OSError("the process list could not be read")
    out = []
    try:
        e = PE()
        e.dwSize = ctypes.sizeof(PE)
        ok = k.Process32FirstW(snap, ctypes.byref(e))
        if not ok:
            raise OSError("the process list could not be read")
        while ok:
            path, name, gone = "", e.szExeFile, False
            t3 = name.lower().startswith(NAMED)
            h = k.OpenProcess(0x1000, False, e.th32ProcessID) if t3 or paths and not parents else None
            if h:
                buf = ctypes.create_unicode_buffer(1024)
                n = ctypes.c_uint32(1024)
                if k.QueryFullProcessImageNameW(h, 0, buf, ctypes.byref(n)):
                    path = buf.value
                elif k.GetExitCodeProcess(h, ctypes.byref(n)):
                    gone = n.value != 259
                k.CloseHandle(h)
            elif t3:
                gone = ctypes.get_last_error() == 87
            if t3 and not path:
                name = UNSURE
            if not t3 or not path and not gone or path and own_program(path):
                out.append((e.th32ProcessID, name, e.th32ParentProcessID if parents else path))
            ok = k.Process32NextW(snap, ctypes.byref(e))
        error = ctypes.get_last_error()
        if error != 18:
            raise OSError(error, 'incomplete process snapshot')
    finally:
        k.CloseHandle(snap)
    return out


def update_installing(procs):
    for name, path in procs:
        if installer_process(name, path):
            return f"the T3 installer is running ({name})"
    return None


def update_busy():
    try:
        return update_installing(processes())
    except Exception as e:
        return f"the process list could not be read ({e})"


def archive_id(p=None):
    try:
        st = (p or ASAR).stat()
        return f"{st.st_mtime_ns}/{st.st_size}"
    except OSError:
        return None


def asar_whole(p):
    try:
        with open(p, "rb") as f:
            return _whole(f, os.fstat(f.fileno()).st_size)
    except Exception:
        return False


def _whole(f, size):
    f.seek(0)
    head = f.read(16)
    if len(head) < 16:
        return False
    header_size = int.from_bytes(head[4:8], "little")
    json_len = int.from_bytes(head[12:16], "little")
    if json_len <= 0 or json_len > size:
        return False
    raw = f.read(json_len)
    if len(raw) != json_len:
        return False
    try:
        tree = json.loads(raw.decode("utf-8"))
        end = 0
        stack = [tree]
        while stack:
            node = stack.pop()
            for v in (node.get("files") or {}).values():
                if "files" in v:
                    stack.append(v)
                elif not v.get("unpacked") and "offset" in v:
                    end = max(end, int(v["offset"]) + int(v.get("size", 0)))
    except (ValueError, TypeError, AttributeError):
        return False
    return size >= 8 + header_size + end


def unpacked_paths(p):
    with open(p, "rb") as f:
        head = f.read(16)
        if len(head) < 16:
            raise RuntimeError(f"{pathlib.Path(p).name}: header cut off")
        json_len = int.from_bytes(head[12:16], "little")
        raw = f.read(json_len)
    if json_len <= 0 or len(raw) != json_len:
        raise RuntimeError(f"{pathlib.Path(p).name}: header cut off")
    tree = json.loads(raw.decode("utf-8"))
    out = set()
    stack = [("", tree)]
    while stack:
        pre, node = stack.pop()
        for name, v in (node.get("files") or {}).items():
            rel = pre + name
            if "files" in v:
                if v.get("unpacked"):
                    out.add(rel + "/")
                stack.append((rel + "/", v))
            elif v.get("unpacked"):
                out.add(rel)
    return out


GLOB_CHARS = set("*?[]{},!()+@\\")


def unpack_pattern(paths):
    names = sorted({p.rsplit("/", 1)[-1] for p in paths})
    for n in names:
        if not n or GLOB_CHARS & set(n):
            raise RuntimeError(f"an unpacked file's name has a pattern character ({n!r}); nothing built, T3 stays as shipped")
    if not names:
        return None
    return names[0] if len(names) == 1 else "{" + ",".join(names) + "}"


def missing_sidecars(paths):
    return sorted(p for p in paths if not (UNPACKED_DIR / p.rstrip("/")).exists())


def check_unpacked(built, want):
    got = unpacked_paths(built)
    if got != want:
        extra, lost = sorted(got - want), sorted(want - got)
        raise RuntimeError("the built file's unpacked files differ from T3's own (added: %s; missing: %s); nothing "
                           "built, T3 stays as shipped" % (", ".join(extra[:5]) or "none", ", ".join(lost[:5]) or "none"))
    gone = missing_sidecars(want)
    if gone:
        raise RuntimeError("T3's app.asar.unpacked folder lacks %d file(s) the program file needs (%s); nothing "
                           "swapped, T3 stays as shipped" % (len(gone), ", ".join(gone[:5])))


def contains(p, needle):
    with open(p, "rb") as f:
        return _scan(f, [needle])[0]


def _scan(f, needles):
    found = [False] * len(needles)
    keep = max(len(n) for n in needles)
    prev = b""
    while True:
        chunk = f.read(8 << 20)
        if not chunk:
            return found
        buf = prev + chunk
        for i, n in enumerate(needles):
            found[i] = found[i] or n in buf
        prev = buf[-keep:]


def has_marker(p):
    return contains(p, MARKER)


def current_build(p):
    return has_marker(p) and contains(p, BUILD_TAG.encode())


def good_original(path, sha):
    try:
        p = pathlib.Path(path)
        if not sha or not p.exists() or not asar_whole(p) or has_marker(p):
            return None
        return (p, sha) if digest(p) == sha else None
    except Exception:
        return None


def original_for(state, patched_sha):
    entry = read_json(ORIGINALS).get(patched_sha) if patched_sha else None
    if isinstance(entry, dict) and entry.get("backup"):
        if not pathlib.Path(entry["backup"]).exists():
            log(f"the recorded original {entry['backup']} no longer exists; not used")
            return None
        got = good_original(entry["backup"], entry.get("sha"))
        if not got:
            log(f"the recorded original {entry['backup']} fails its check; not used")
        return got
    if state.get("backup") and state.get("backup_sha") and state.get("patched") == patched_sha:
        got = good_original(state["backup"], state["backup_sha"])
        if not got:
            log(f"the recorded original {state['backup']} fails its check; not used")
        return got
    if state.get("backup") and not state.get("backup_sha"):
        log("state.json is from before sha256 records; its backup is not trusted. To undo the mod, reinstall T3")
    return None


def backup_for_broken(state):
    if not state.get("backup") or not state.get("backup_sha"):
        log("no sha256-checked original is recorded; reinstall T3")
        return None
    if not same_release(state.get("release")):
        log("the recorded original was made for T3 release %s, but %s is installed; reinstall T3"
            % (state.get("release") or "(not recorded)", release() or "(unreadable)"))
        return None
    got = good_original(state["backup"], state["backup_sha"])
    if not got:
        log(f"the recorded original {state['backup']} fails its check; reinstall T3")
    return got


def same_release(rel):
    return bool(rel) and rel == release()


_lock_fh = None


def try_lock(path):
    import msvcrt
    try:
        fh = open(path, "a+b")
    except OSError:
        return None
    try:
        fh.seek(0)
        msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError:
        fh.close()
        return None
    return fh


def take_lock():
    global _lock_fh
    fh = try_lock(LOCK)
    if fh is None:
        return False
    _lock_fh = fh
    return True


def drop_lock():
    global _lock_fh
    if _lock_fh is None:
        return
    try:
        import msvcrt
        _lock_fh.seek(0)
        msvcrt.locking(_lock_fh.fileno(), msvcrt.LK_UNLCK, 1)
    except OSError:
        pass
    try:
        _lock_fh.close()
    except OSError:
        pass
    _lock_fh = None


def require_closed(dest):
    running = t3_running()
    if running is not False:
        raise Held(("T3 is open" if running else "could not tell whether T3 runs")
                   + f"; {dest.name} left as it was", "waiting" if running else "deferred")


def put_file(src, dest, keep_time=False, want=None, expect=_ANY, guard=None):
    tmp = dest.with_name(dest.name + ".t3split-new")
    try:
        want = want or digest(src)
        (shutil.copy2 if keep_time else shutil.copyfile)(src, tmp)
        if not asar_whole(tmp) or digest(tmp) != want:
            raise RuntimeError(f"copy of {src.name} came out incomplete or different; {dest.name} left as it was")
        tries = 5
        while True:
            why = update_busy()
            if why:
                raise Held(f"a T3 update may be installing ({why}); {dest.name} left as it was")
            if expect is not _ANY and digest(dest) != expect:
                raise Held(f"{dest.name} changed since this run looked at it (a T3 update?); left as it was")
            if guard is not None and not guard():
                raise Held(f"T3's release changed since this run looked at it; {dest.name} left as it was")
            require_closed(dest)
            try:
                os.replace(tmp, dest)
                return
            except PermissionError:
                tries -= 1
                if not tries:
                    require_closed(dest)
                    raise
                time.sleep(0.25)
    finally:
        if tmp.exists():
            try:
                tmp.unlink()
            except OSError:
                pass


def nightly_hook(source):
    bridge = HERE / 'nightly-handoff.cjs'
    python = pathlib.Path(sys.executable).with_name('python.exe')
    anchor = ('return try_({\n\t\t\t\ttry: () => '
              'import_main.autoUpdater.quitAndInstall(isSilent, isForceRunAfter),')
    checks = (anchor, 'if (options.isForceRunAfter) args.push("--force-run");',
              'isSilent ? isForceRunAfter : this.autoRunAppAfterInstall',
              'return tryPromise({\n\t\t\t\t\ttry: () => installDebInBackground(',
              'const DESKTOP_UPDATE_INSTALL_RECORD_FILE = "desktop-update-install.json";')
    if not all(path.is_file() for path in (bridge, HERE / 'nightly_handoff.py', python)) or not all(
            source.count(check) == 1 for check in checks):
        log('Nightly handoff not available for this build; retaining native relaunch')
        return source
    update = f'''return tryPromise({{
                try: async () => {{
                    const updater = import_main.autoUpdater;
                    let deferRelaunch = false;
                    if (isSilent && isForceRunAfter && process.platform === "win32") {{
                        try {{
                            deferRelaunch = await require({json.dumps(str(bridge))})(updater, {json.dumps(str(python))}) === true;
                        }} catch {{}}
                    }}
                    return updater.quitAndInstall(isSilent, deferRelaunch ? false : isForceRunAfter);
                }},'''
    return source.replace(anchor, update)


def clear(*paths):
    for p in paths:
        if p.exists():
            shutil.rmtree(p) if p.is_dir() else p.unlink()


def build(original, sha):
    copy = WORK / "app.asar.original"
    unpacked = [pathlib.Path(str(p) + ".unpacked") for p in (copy, BUILT)]
    clear(SRC, copy, BUILT, *unpacked)
    WORK.mkdir(exist_ok=True)
    shutil.copyfile(original, copy)
    if digest(copy) != sha:
        raise Held("the program file changed while it was copied (a T3 update?); nothing built")
    want_unpacked = unpacked_paths(copy)
    if any(p.endswith("/") for p in want_unpacked):
        raise RuntimeError("T3's program file keeps a whole folder unpacked; this build cannot copy that exactly; "
                           "nothing built, T3 stays as shipped")
    pattern = unpack_pattern(want_unpacked)
    gone = missing_sidecars(want_unpacked)
    if gone:
        raise RuntimeError("T3's app.asar.unpacked folder lacks %d file(s) its program file lists (%s); nothing built, "
                           "T3 stays as shipped" % (len(gone), ", ".join(gone[:5])))
    for p in want_unpacked:
        side = unpacked[0] / p
        side.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(UNPACKED_DIR / p, side)
    asar("extract", str(copy), str(SRC))
    clear(copy, unpacked[0])
    dist = SRC / "apps" / "desktop" / "dist-electron"
    main, boot = dist / "main.cjs", dist / "boot.cjs"
    src = main.read_bytes().decode("utf-8")
    forms = trust_forms(src)
    if forms is None or src.count(forms[0]) != 1:
        raise RuntimeError("T3 changed its window check; nothing built, T3 stays as shipped")
    src = src.replace(*forms)
    b = boot.read_bytes().decode("utf-8")
    errlog = json.dumps(str(HERE / "split.log"))
    line = (f'try {{ require({json.dumps(str(MOD))}); }} catch (e) {{ try {{ require("fs").appendFileSync({errlog}, '
            f'new Date().toISOString() + " mod failed to load: " + (e && e.stack || e) + "\\n"); }} catch {{}} }}\n')
    if b.count(BOOT_ANCHOR) != 1:
        raise RuntimeError("T3 changed its start file; nothing built, T3 stays as shipped")
    b = b.replace(BOOT_ANCHOR, line + BUILD_TAG + "\n" + BOOT_ANCHOR)
    if EXE.name == 'T3 Code (Nightly).exe':
        src = nightly_hook(src)
    main.write_bytes(src.encode("utf-8"))
    boot.write_bytes(b.encode("utf-8"))
    asar("pack", str(SRC), str(BUILT), *(("--unpack", pattern) if pattern else ()))
    if not asar_whole(BUILT) or not has_marker(BUILT):
        raise RuntimeError("the built file is not whole; nothing swapped")
    try:
        check_unpacked(BUILT, want_unpacked)
    except Exception:
        BUILT.unlink()
        raise
    log(f"built mod version {BUILD_VERSION} from {sha[:16]} ({len(want_unpacked)} unpacked files, same as T3's)")
    return digest(BUILT)


def ensure_built(state, original, sha):
    if (state.get("built_for") == sha and state.get("built_version") == BUILD_VERSION
            and BUILT.exists() and digest(BUILT) == state.get("built_sha")):
        return
    built = build(original, sha)
    state.update(built_for=sha, built_version=BUILD_VERSION, built_sha=built)
    save_state(state)


def keep_backup(sha):
    BACKUP.mkdir(exist_ok=True)
    keep = BACKUP / f"app.asar.{sha[:16]}"
    if not good_original(keep, sha):
        part = keep.with_name(keep.name + ".part")
        shutil.copy2(ASAR, part)
        if digest(part) != sha:
            part.unlink()
            raise Held("the program file changed while its backup was made (a T3 update?); nothing swapped")
        os.replace(part, keep)
    return keep


def swap_in(state, current, path, original, rel, lift):
    built = state["built_sha"]
    check_unpacked(BUILT, unpacked_paths(path))
    remember(built, path, original, rel)
    state.update(original=original, backup=str(path), backup_sha=original, release=rel, swapping=built)
    state.pop("lifts", None)
    if lift:
        state["lifts"] = built
    save_state(state)
    put_file(BUILT, ASAR, want=built, expect=current)
    state.update(patched=built, build_version=BUILD_VERSION)
    if lift:
        lift_off(state)
    for k in ("swapping", "waiting_for", "upgrade_blocked"):
        state.pop(k, None)
    save_state(state)
    log(f"mod build {BUILD_VERSION} swapped in; original kept at {path}")


def recorded_release(state, patched_sha):
    entry = read_json(ORIGINALS).get(patched_sha)
    if isinstance(entry, dict) and entry.get("release"):
        return entry["release"]
    return state.get("release") if state.get("patched") == patched_sha else None


def upgrade(state, current, lift):
    orig = original_for(state, current)
    if not orig:
        if state.get("upgrade_blocked") != current:
            state["upgrade_blocked"] = current
            save_state(state)
            log("the mod's build is out of date, but no checked original backup was found; left as it is")
        return "in"
    ensure_built(state, *orig)
    if t3_running() is not False:
        if state.get("waiting_for") != state["built_sha"]:
            state["waiting_for"] = state["built_sha"]
            save_state(state)
            log(f"mod version {BUILD_VERSION} ready; it goes in the next time this runs while T3 is closed")
        return "in"
    swap_in(state, current, *orig, recorded_release(state, current), lift)
    return "in"


ACTIONS = ("--off", "--rollback", "--on", "--status")
USAGE = ("use one of: (nothing), --on, --off [--this-release], --rollback --expect-archive <mtime_ns>/<size> --expect-release "
         "<release>, --status, --help; --live <folder> goes with any of them")
HELP = """Puts the add-on into T3's program file, and takes it out again. T3 has to be closed for either.

  patch_t3.py            build if needed, and put it in when T3 is closed
  patch_t3.py --on       the same, also after --off or --rollback
  patch_t3.py --off      put T3's own program file back; the add-on stays off until --on
  patch_t3.py --off --this-release   the same, but a later T3 release is tried again
  patch_t3.py --rollback --expect-archive <mtime_ns>/<size> --expect-release <release>
                         the same as --off, for that T3 release only
  patch_t3.py --status   say what is in T3's program file now, and change nothing
  --live <folder>        with any of them: work for the add-on in that folder

Exit codes: 0 the add-on is in, 10 T3's own file is in, 11 built and waiting for T3 to close, 12 another run is busy,
13 the program file could not be read, 14 T3 may be updating, 15 the request was out of date, 16 an older build is in,
1 something failed, 2 bad options."""
VALUED = ("--expect-archive", "--expect-release")


def refuse(msg):
    print(f"patch_t3.py: {msg}", file=sys.stderr)
    print(USAGE, file=sys.stderr)
    sys.exit(2)


def take_live(args):
    if "--live" not in args:
        return None, args
    i = args.index("--live")
    named, rest = args[i + 1:i + 2], args[:i] + args[i + 2:]
    if not named or not named[0] or named[0].startswith("--") or "--live" in rest:
        refuse("--live needs one folder")
    folder = pathlib.Path(named[0]).resolve()
    if not folder.is_dir():
        refuse(f"--live: there is no folder {folder}")
    return folder, rest


def parse_args(args):
    if args in (["-h"], ["--help"]):
        print(HELP)
        sys.exit(0)
    only, args = "--this-release" in args, [a for a in args if a != "--this-release"]
    expect, rest, i = {}, [], 0
    while i < len(args):
        a = args[i]
        if a in VALUED:
            if i + 1 >= len(args) or not args[i + 1] or args[i + 1].startswith("--") or a in expect:
                refuse(f"{a} needs one value")
            expect[a] = args[i + 1]
            i += 2
            continue
        rest.append(a)
        i += 1
    unknown = [a for a in rest if a not in ACTIONS]
    if unknown:
        refuse(f"unknown option {unknown[0]}")
    asked = [a for a in ACTIONS if a in rest]
    if len(asked) > 1:
        refuse(f"pick one action; {' and '.join(asked)} cannot go together")
    action = asked[0] if asked else None
    if expect and action != "--rollback":
        refuse("--expect-archive and --expect-release go only with --rollback")
    if action == "--rollback" and len(expect) != len(VALUED):
        refuse("--rollback needs both --expect-archive and --expect-release")
    if only and action != "--off":
        refuse("--this-release goes only with --off")
    return action, {"--this-release": True} if only else expect


def contain_offline_build():
    import ctypes as c
    from ctypes import wintypes as w

    class JobLimits(c.Structure):
        _fields_ = [("times", c.c_int64 * 2), ("flags", w.DWORD),
                    ("working_sets", c.c_size_t * 2), ("active", w.DWORD),
                    ("affinity", c.c_size_t), ("priority", w.DWORD), ("schedule", w.DWORD),
                    ("io", c.c_uint64 * 6), ("memory", c.c_size_t * 4)]

    k = c.WinDLL("kernel32", use_last_error=True)
    k.CreateJobObjectW.argtypes = [c.c_void_p, w.LPCWSTR]
    k.CreateJobObjectW.restype = w.HANDLE
    k.SetInformationJobObject.argtypes = [w.HANDLE, c.c_int, c.c_void_p, w.DWORD]
    k.AssignProcessToJobObject.argtypes = [w.HANDLE, w.HANDLE]
    k.GetCurrentProcess.restype = w.HANDLE
    k.CloseHandle.argtypes = [w.HANDLE]
    job = k.CreateJobObjectW(None, None)
    if not job:
        raise c.WinError(c.get_last_error())
    limits = JobLimits()
    limits.flags = 0x2000
    if (not k.SetInformationJobObject(job, 9, c.byref(limits), c.sizeof(limits))
            or not k.AssignProcessToJobObject(job, k.GetCurrentProcess())):
        error = c.get_last_error()
        k.CloseHandle(job)
        raise c.WinError(error)
    return job


def main():
    live, args = take_live(sys.argv[1:])
    if live:
        use_folder(live)
    if os.environ.pop("T3_NIGHTLY_OFFLINE_PATCH", "") == "1":
        try:
            _build_job = contain_offline_build()
        except OSError as e:
            log(f"offline build skipped: could not contain packaging processes ({e})")
            return 1
    action, expect = parse_args(args)
    if live and action in (None, "--on") and not MOD.is_file():
        refuse(f"--live: {live} does not hold the add-on")
    if action == "--status":
        return status()
    if not take_lock():
        log("another run of patch_t3.py is busy (patch.lock); this one skipped")
        return RC["busy"]
    try:
        return RC.get(run(action, expect), 1)
    finally:
        drop_lock()


def status():
    try:
        with open(ASAR, "rb") as f:
            if not _whole(f, os.fstat(f.fileno()).st_size):
                print("program file: cut off")
                return RC["error"]
            f.seek(0)
            marked, current = _scan(f, [MARKER, BUILD_TAG.encode()])
    except FileNotFoundError:
        print("program file: missing")
        return RC["error"]
    except Exception as e:
        print(f"program file: could not be read ({e})")
        return RC["unreadable"]
    print("program file: " + (f"mod build {BUILD_VERSION}" if marked and current else "an older mod build" if marked
                              else "not patched"))
    return RC["off"] if not marked else RC["in"] if current else RC["older"]


def mark_off(state, rel=None):
    lift_off(state)
    state["off"] = True
    if not rel:
        return ""
    state["off_release"] = rel
    return f"; off for T3 {rel} only, a later release is tried again"


def settle_undo(state):
    undo = state["undo"]
    if program_digest() == undo.get("patched"):
        state.pop("undo")
        save_state(state)
        return
    state["patched"] = None
    note = mark_off(state, undo.get("release"))
    save_state(state)
    log("an earlier run put the original back but could not record it; recorded now, mod off" + note)


def settle_lift(state):
    if program_digest() == state["lifts"]:
        lift_off(state)
        log("an earlier run put the mod in but could not record it; the off switch is lifted now")
    else:
        state.pop("lifts")
    save_state(state)


def turn_off(state, expect):
    only, expect = "--this-release" in expect, {k: v for k, v in expect.items() if k in VALUED}
    what = "--rollback" if expect else "--off"
    running = t3_running()
    if running is not False:
        log(f"{what}: " + ("close T3 first" if running else "whether T3 runs could not be told; nothing done"))
        return "waiting" if running else "deferred"
    want_id, want_rel = expect.get("--expect-archive"), release() if only else expect.get("--expect-release")
    if only and not want_rel:
        log(f"{what}: T3's release could not be read; nothing done, tried again later")
        return "deferred"
    def changed():
        if not expect:
            return None
        got_id, got_rel = archive_id(), release()
        if got_id is None or got_rel is None:
            return "deferred", "the program file's identity or T3's release could not be read"
        if got_id != want_id:
            return "superseded", "the program file changed since this rollback was asked for (an update?)"
        if got_rel != want_rel:
            return "superseded", f"T3's release is no longer {want_rel} (an update?)"
        return None
    why = changed()
    if why:
        log(f"{what}: {why[1]}; " + ("request dropped" if why[0] == "superseded" else "nothing done, tried again later"))
        return why[0]
    current = program_digest()
    why = changed()
    if why:
        log(f"{what}: {why[1]} while this run read it; " + ("request dropped" if why[0] == "superseded" else "nothing done, tried again later"))
        return why[0]
    broken = current is None or not asar_whole(ASAR)
    if not broken and not has_marker(ASAR):
        if expect:
            log(f"{what}: the program file no longer carries the mod; request dropped")
            return "superseded"
        note = mark_off(state, want_rel)
        save_state(state)
        log(f"{what}: the program file is not a patched one (a T3 update?); left as it is, mod off" + note)
        return "off"
    orig = backup_for_broken(state) if broken else original_for(state, current)
    if not orig:
        log(f"{what}: no checked original backup was found; reinstall T3" + (" (the program file is cut off)" if broken else ""))
        return "error"
    path, sha = orig
    state["undo"] = {"patched": current, "release": want_rel}
    try:
        save_state(state)
    except OSError as e:
        raise Held(f"{STATE.name} could not be written ({e}); {ASAR.name} left as it was") from e
    try:
        put_file(path, ASAR, keep_time=True, want=sha, expect=current,
                 guard=(lambda: release() == want_rel) if want_rel else None)
    except Exception:
        state.pop("undo")
        try:
            save_state(state)
        except OSError:
            pass
        raise
    if digest(ASAR) != sha:
        log(f"{what}: the program file does not match the original after putting it back; needs a look by hand")
        return "error"
    state["patched"] = None
    note = mark_off(state, want_rel)
    save_state(state)
    log(f"original put back and checked ({path.name}); mod off" + (" (the program file was cut off)" if broken else "")
        + note)
    return "off"


def drop_gone_originals():
    m = read_json(ORIGINALS)
    arch = os.path.normcase(str(ARCHIVE.parent))
    gone = [k for k, e in m.items() if isinstance(e, dict) and e.get("backup")
            and os.path.normcase(str(pathlib.Path(e["backup"]))).startswith(arch)
            and not pathlib.Path(e["backup"]).exists()]
    for k in gone:
        m.pop(k)
    if gone:
        write_json(ORIGINALS, m)
        log(f"dropped {len(gone)} originals.json record(s) whose archived original no longer exists")
    return len(gone)


def keep_originals(state):
    drop_gone_originals()
    files = sorted((p for p in BACKUP.glob("app.asar.*") if p.is_file() and not p.name.endswith(".part")),
                   key=lambda p: p.stat().st_mtime, reverse=True)
    if not files:
        return []
    m = read_json(ORIGINALS)
    rel_of = {}
    for entry in m.values():
        if isinstance(entry, dict) and entry.get("backup"):
            if entry.get("release"):
                rel_of[os.path.normcase(str(pathlib.Path(entry["backup"])))] = entry["release"]
    now = release()
    if not now:
        return []
    key = lambda p: os.path.normcase(str(p))
    keep = {key(p) for p in files if rel_of.get(key(p)) == now}
    if state.get("backup"):
        keep.add(key(pathlib.Path(state["backup"])))
    older = [p for p in files if rel_of.get(key(p)) != now]
    if older:
        keep.add(key(older[0]))
    moved = []
    for p in files:
        if key(p) in keep:
            continue
        ARCHIVE.mkdir(parents=True, exist_ok=True)
        dest = ARCHIVE / p.name
        if dest.exists():
            dest = ARCHIVE / f"{p.name} {dt.datetime.now():%Y-%m-%d %H%M%S}"
        os.replace(p, dest)
        for entry in m.values():
            if isinstance(entry, dict) and entry.get("backup") and key(pathlib.Path(entry["backup"])) == key(p):
                entry["backup"] = str(dest)
        moved.append(p.name)
    if moved:
        write_json(ORIGINALS, m)
        log(f"moved {len(moved)} older original(s) to {ARCHIVE}: {', '.join(moved)}")
    return moved


def run(action, expect=None):
    what = f"{action}: " if action else ""
    try:
        state = load_state()
        if action in ("--off", "--rollback"):
            return turn_off(state, expect or {})
        return turn_on(state, action == "--on")
    except Held as e:
        log(f"{what}stopped for safety, tried again later: {e}")
        return e.code
    except Exception as e:
        log(f"{what}error: {e}")
        return "error"


def program_digest():
    try:
        return digest(ASAR)
    except OSError as e:
        raise Held(f"the program file could not be read ({e})") from e


def turn_on(state, asked):
    why = update_busy()
    if why:
        if state.get("deferred") != why:
            state["deferred"] = why
            save_state(state)
            log(f"nothing done: a T3 update may be installing ({why}); tried again next run")
        return "deferred"
    if state.pop("deferred", None) is not None:
        save_state(state)
    if "undo" in state:
        settle_undo(state)
    if "lifts" in state:
        settle_lift(state)
    rel = release()
    lift = mod_off(state, rel)
    if lift and not asked:
        return "off"
    was = state.get("off_release")
    if not lift and lift_off(state):
        save_state(state)
        log(f"a new T3 release ({rel}): the off switch left by a rollback on {was} no longer applies")
    seen = program_digest()
    if seen is None or not asar_whole(ASAR):
        seen = repair(state, seen)
    try:
        return install(state, seen, lift)
    except Held:
        raise
    except Exception as e:
        if update_busy() or program_digest() != seen:
            raise Held(f"T3's program file was changing, a T3 update? ({e})") from e
        raise


def repair(state, seen):
    got = backup_for_broken(state)
    if not got:
        raise RuntimeError("the program file is cut off and no checked original backup was found; reinstall T3")
    path, sha = got
    rel = state.get("release")
    put_file(path, ASAR, keep_time=True, want=sha, expect=seen, guard=lambda: same_release(rel))
    log("the program file was cut off; original put back")
    return sha


def install(state, current, lift=False):
    if has_marker(ASAR):
        if state.get("patched") != current:
            orig = original_for(state, current)
            state.update(patched=current)
            state.pop("swapping", None)
            if orig:
                rel = recorded_release(state, current) or release()
                remember(current, orig[0], orig[1], rel)
                state.update(backup=str(orig[0]), backup_sha=orig[1], original=orig[1], release=rel)
            else:
                for k in ("backup", "backup_sha", "original", "release"):
                    state.pop(k, None)
            save_state(state)
            log("the program file carries the mod; recorded in state.json")
        elif not state.get("release") and (orig := original_for(state, current)):
            rel = release()
            if rel:
                remember(current, orig[0], orig[1], rel)
                state["release"] = rel
                save_state(state)
                log(f"recorded T3 release {rel} for the original backup")
        if not current_build(ASAR):
            return upgrade(state, current, lift)
        if lift and lift_off(state):
            save_state(state)
        return "in"
    ensure_built(state, ASAR, current)
    if t3_running() is not False:
        if state.get("waiting_for") != current:
            log("mod ready; it goes in the next time this runs while T3 is closed")
            state["waiting_for"] = current
            save_state(state)
        return "waiting"
    swap_in(state, current, keep_backup(current), current, release(), lift)
    try:
        keep_originals(state)
    except Exception as e:
        log(f"older originals not moved: {e}")
    return "in"


if __name__ == "__main__":
    sys.exit(main())
