import ctypes, datetime as dt, hashlib, json, os, pathlib, re, shutil, stat, subprocess, sys, time, urllib.request, warnings

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import addon_set as S

P = S.P
SIGNED_FOR = "t3-addon"
LIST, SIGNATURE = "version.json", "version.json.sig"
BAR = ("t3-usage-bar/refresh_usage.py", "t3-usage-bar/update_bar.py")
BESIDE = {LIST, SIGNATURE, "README.md", ".gitattributes"}
PARTS = ("typing box", "Scheduled", "sidebar", "remove box")
NEEDED = {f"t3-split/{S.LIST}", f"t3-split/{S.LOADER}", "t3-split/addon_set.py", "t3-split/patch_t3.py", "t3-split/auto_reinstall.py", *BAR}
WORD = r"[A-Za-z0-9_-][A-Za-z0-9_.-]*"
PLACE = re.compile(rf"t3-split/(?:{WORD}\.(?:cjs|js|py|ps1|txt)|manifest\.json|(?:app|page)/(?:{WORD}/)*{WORD}\.c?js)")
RESERVED = re.compile(r"(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\..*)?", re.I)
MOST_FILES, MOST_BYTES = 1000, 40 << 20
CLICK = 'Open "Update T3 add-on" again'


class Stop(Exception):
    def __init__(self, said, code=1):
        super().__init__(said)
        self.code = code



def as_numbers(text):
    if not isinstance(text, str) or not re.fullmatch(r"[0-9]{1,8}(\.[0-9]{1,8}){0,5}", text):
        raise Stop("The version has no proper number. Nothing was changed.")
    parts = [int(n) for n in text.split(".")]
    while len(parts) > 1 and not parts[-1]:
        parts.pop()
    return tuple(parts)


def bad_name(names):
    seen = {}
    for name in names:
        parts = name.split("/")
        if name not in BESIDE and name not in BAR and not PLACE.fullmatch(name):
            return name
        if len(name) > 160 or any(RESERVED.fullmatch(p) or p.endswith(".") for p in parts) or parts[-1].lower() in S.NOT_OURS:
            return name
        for n in range(1, len(parts) + 1):
            path, kind = "/".join(parts[:n]), n == len(parts)
            if seen.setdefault(path.lower(), (path, kind)) != (path, kind):
                return name
    return None


class Version:
    def __init__(self, files, listed):
        self.files, self.number, self.t3 = files, listed["number"], str(listed.get("t3") or "")
        self.sha256 = hashlib.sha256(files[LIST]).hexdigest()
        self.set = plain(files[f"t3-split/{S.LIST}"])


def plain(data):
    return hashlib.sha256(data.replace(b"\r\n", b"\n")).hexdigest()


def check(files, signed, floors=()):
    if LIST not in files or SIGNATURE not in files or not signed(files[LIST], files[SIGNATURE]):
        raise Stop("The new version is not signed with the right key, so it was not used. Nothing was changed.")
    try:
        listed = json.loads(files[LIST].decode("utf-8"))
        sums = dict(listed["files"])
        new = as_numbers(listed["number"])
    except (ValueError, KeyError, TypeError) as e:
        raise Stop("The new version's list of files cannot be read, so it was not used. Nothing was changed.") from e
    for floor in floors:
        if new < as_numbers(floor["number"]):
            raise Stop(f"Version {listed['number']} is older than version {floor['number']}, which was here or was named at the setup, "
                       "so it was not used. Nothing was changed.")
        if new == as_numbers(floor["number"]) and hashlib.sha256(files[LIST]).hexdigest() != floor["sha256"]:
            raise Stop(f"Version {listed['number']} is not the same as the version {floor['number']} known here, so it was not used. "
                       "Nothing was changed.")
    broken = "The new version is damaged or not complete ({}), so it was not used. Nothing was changed."
    if name := bad_name(sorted({*files, *map(str, sums)})):
        raise Stop(broken.format(f"a file name that is not allowed: {name[:80]}"))
    if missing := sorted({*sums, *NEEDED} - {*files}) or sorted({*files} - {LIST, SIGNATURE} - {*sums}):
        raise Stop(broken.format(f"its files are not the ones on its list: {missing[0]}"))
    for name, sha256 in sums.items():
        if hashlib.sha256(files[name]).hexdigest() != sha256:
            raise Stop(broken.format(f"{name} was changed"))
    try:
        own = json.loads(files[f"t3-split/{S.LIST}"].decode("utf-8"))
        own = {f"t3-split/{n}": s for n, s in {**own["files"], **own["tools"]}.items()}
    except (ValueError, KeyError, TypeError, AttributeError) as e:
        raise Stop(broken.format("the add-on's own list cannot be read")) from e
    there = {n for n in files if n.startswith("t3-split/")} - {f"t3-split/{S.LIST}"}
    if there != {*own} or any(plain(files[n]) != s for n, s in own.items()):
        raise Stop(broken.format("the add-on's own list does not match its files"))
    for name, data in files.items():
        if name.endswith(".py"):
            try:
                with warnings.catch_warnings():
                    warnings.simplefilter("ignore")
                    compile(data, name, "exec", dont_inherit=True)
            except (SyntaxError, ValueError) as e:
                raise Stop(broken.format(f"{name} does not work with this PC's Python")) from e
    return Version(files, listed)



class Updater:
    WATCH = 300
    PATIENCE = 300
    POLL = 1.0
    FETCH = 120
    PATCH = 1500
    LOOK = 120

    def __init__(self, home=HERE, say=None, ask=None, before_patch=None):
        self.home = pathlib.Path(home)
        self.live, self.bar = self.home.parent / "t3-split", self.home.parent / "t3-usage-bar"
        self._say, self._ask, self.before_patch = say or (lambda text: print(text, flush=True)), ask, before_patch
        self.note, self.lock, self.last, self.result = None, None, None, 0


    def log(self, text):
        try:
            file = self.home / "update.log"
            if file.exists() and file.stat().st_size > 512 << 10:
                os.replace(file, self.home / "update.old.log")
            with open(file, "a", encoding="utf-8") as f:
                f.write(f"{dt.datetime.now():%Y-%m-%d %H:%M:%S} {text}\n")
        except OSError:
            pass

    def say(self, text):
        if text != self.last:
            self.last = text
            self.log("said: " + text)
            self._say(text)

    def open(self):
        for _ in range(10):
            self.lock = self.lock or P.try_lock(self.home / "update.lock")
            if self.lock:
                break
            time.sleep(0.1)
        else:
            raise Stop("The updater is already open in another window.")
        if self.note is None:
            self.note = self.read_note()

    def read_note(self):
        found, damaged = [], []
        for file in self.notes():
            if not file.exists():
                continue
            try:
                found.append(whole_note(P.read_json(file)))
            except (P.Held, ValueError) as e:
                self.log(f"{file.name} cannot be used: {e}")
                damaged.append(file)
        if found:
            best = max(found, key=lambda note: as_numbers(note["highest"]["number"]))
            if found != [best, best]:
                for file in self.notes():
                    P.write_json(file, best)
            return best
        if damaged:
            raise Stop(f"The updater's own notes cannot be read, so it does not know which version was here. Nothing was changed. "
                       f"Ask for help, and name this file: {damaged[0]}")
        return {}

    def notes(self):
        return self.home / "record.json", self.home / "record copy.json"

    def close(self):
        if self.lock is not None:
            self.lock.close()
            self.lock = None

    def save(self):
        for file in self.notes():
            P.write_json(file, self.note)

    @property
    def way(self):
        return self.note.get("under_way")

    def to(self, step, **more):
        self.log(f"next: {step} {more or ''}")
        self.note["under_way"] = {**self.way, **more, "step": step}
        self.save()

    def failed(self, sha256):
        return next((f for f in self.note.get("failed", []) if f["sha256"] == sha256), None)


    def run(self, args, seconds, **k):
        self.log("runs: " + " ".join(f'"{a}"' if " " in str(a) else str(a) for a in args))
        feed = k.pop("input", None)
        child = subprocess.Popen([str(a) for a in args], stdin=subprocess.PIPE if feed is not None else subprocess.DEVNULL,
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=P.NO_WINDOW, **k)
        try:
            out, err = child.communicate(feed, timeout=seconds)
            code = child.returncode
        except subprocess.TimeoutExpired:
            system = pathlib.Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32"
            subprocess.run([str(system / "taskkill.exe"), "/PID", str(child.pid), "/T", "/F"], capture_output=True, creationflags=P.NO_WINDOW)
            out, err, code = b"", b"it took too long", None
        self.log(f"exit {code}" + "".join("\n    " + re.sub("://.*@", "://", line) for line in err.decode("utf-8", "replace").strip().splitlines()[-12:]))
        return code, out, err.decode("utf-8", "replace")

    def tool(self, folder, name, *args, seconds=1800):
        code, out, _ = self.run([sys.executable, "-I", "-B", pathlib.Path(folder) / name, *args], seconds, cwd=self.home)
        for line in out.decode("utf-8", "replace").strip().splitlines()[-6:]:
            self.log("    " + line)
        return code

    def own(self, name, *args):
        return self.tool(self.home, name, *args)

    def patcher(self, *action):
        return self.tool(self.live, "patch_t3.py", *action, seconds=self.LOOK if "--status" in action else self.PATCH)

    def patched(self):
        if not (self.live / "patch_t3.py").is_file():
            code = self.own("patch_t3.py", "--status")
            return "shipped" if code == 10 else "older" if code in (0, 16) else "unknown"
        return {0: "in", 16: "older", 10: "shipped"}.get(self.patcher("--status"), "unknown")

    def was_shipped(self):
        if self.patched() != "shipped":
            return False
        P.EXE = P._find_exe()
        rel = P.release()
        try:
            if P.mod_off(P.read_json(self.live / "state.json"), rel):
                return True
            tried = (P.read_json(self.live / S.WATCH).get("tries") or {}).get(rel)
        except P.Held as e:
            self.log(f"whether the add-on was switched off is not known, so T3 counts as shipped: {e}")
            return True
        return bool(tried) and not re.search(r"exit 0$|mod in", str(tried.get("result")))

    def off_for_good(self):
        try:
            state = P.read_json(self.live / "state.json")
        except P.Held:
            return True
        return bool(state.get("off")) and not state.get("off_release")

    def good_parts(self):
        good, last = self.note.get("good"), self.report()
        if not good:
            return None
        if last and last.get("set") == good["set"]:
            return {**good["parts"], **last["parts"]}
        return good["parts"]


    def settings(self):
        try:
            return json.loads((self.home / "settings.json").read_text(encoding="utf-8-sig"))
        except (OSError, ValueError) as e:
            raise Stop("The updater's settings cannot be read. Run the setup again. Nothing was changed.") from e

    def git_folder(self):
        saved = self.settings().get("git")
        usual = [os.path.join(os.environ.get(root, ""), *more, "Git", "cmd", "git.exe")
                 for root, more in (("ProgramFiles", ()), ("LOCALAPPDATA", ("Programs",)), ("ProgramFiles(x86)", ()))]
        for file in filter(None, [saved, *usual]):
            if (git := pathlib.Path(file)).is_file():
                for folder in list(git.parents)[1:3]:
                    if (folder / "usr" / "bin" / "ssh-keygen.exe").is_file():
                        return git, folder / "usr" / "bin"
        raise Stop("Git is missing on this PC. Run the setup again. Nothing was changed.")

    def git(self, repo, *args, seconds=60, **k):
        env = {n: v for n, v in os.environ.items() if not n.upper().startswith(("GIT_", "SSH_"))}
        env.update(GIT_CONFIG_NOSYSTEM="1", GIT_CONFIG_GLOBAL="NUL", GIT_TERMINAL_PROMPT="0", GCM_INTERACTIVE="never", GIT_OPTIONAL_LOCKS="0", LC_ALL="C")
        if not urllib.request.proxy_bypass("github.com") and (proxy := urllib.request.getproxies().get("https")):
            env["HTTPS_PROXY"] = proxy
        fixed = [x for o in ("core.autocrlf=false", "core.hooksPath=NUL", "core.longpaths=true", "gc.auto=0", "maintenance.auto=false",
                             "credential.helper=", "fetch.recurseSubmodules=false",
                             "http.sslBackend=schannel", "http.schannelCheckRevoke=false", "http.lowSpeedLimit=1000", "http.lowSpeedTime=30") for x in ("-c", o)]
        return self.run([self.git_folder()[0], *fixed, "-C", repo, *args], seconds, env=env, **k)

    def scratch(self):
        work = self.home / "work"
        clear(work)
        work.mkdir(parents=True, exist_ok=True)
        folder = work / f"{os.getpid()} {time.time_ns()}"
        folder.mkdir()
        return folder

    def fetch(self):
        self.say("Looking for a new version...")
        repo, why = self.scratch() / "repo", ""
        repo.mkdir()
        if self.git(repo, "init", "--quiet", "--bare", "--template=", ".")[0] != 0:
            raise Stop("Git does not work on this PC. Run the setup again. Nothing was changed.")
        for address in self.settings().get("addresses") or []:
            code, _, said = self.git(repo, "fetch", "--quiet", "--depth=1", "--no-tags", "--no-recurse-submodules", address,
                                     "+refs/heads/main:refs/heads/main", seconds=self.FETCH)
            if code == 0:
                break
            why += said.lower()
        else:
            if "certificate" in why or "schannel" in why or "sec_e_" in why:
                raise Stop("This PC could not make a safe connection to GitHub, so nothing was fetched. Look whether the date and time of this PC "
                           "are right, and try again. Nothing was changed.")
            if "could not read username" in why or "authentication failed" in why or "not found" in why:
                raise Stop("The add-on is not at its place on GitHub any more. Look on the page you had it from. Nothing was changed.")
            raise Stop("GitHub could not be reached. Check the internet connection and try again. On a company network, a proxy can be in the way. Nothing was changed.")
        code, out, _ = self.git(repo, "ls-tree", "-r", "-z", "-l", "--full-tree", "refs/heads/main")
        rows = [re.fullmatch(rb"(\d+) (\w+) ([0-9a-f]+) +(\S+)\t(.+)", row, re.S) for row in out.split(b"\0") if row]
        broken = "The new version is damaged or not complete ({}), so it was not used. Nothing was changed."
        if code != 0 or not rows or not all(rows):
            raise Stop(broken.format("it cannot be read"))
        odd = [r for r in rows if r[1] != b"100644" or r[2] != b"blob"]
        if odd:
            raise Stop(broken.format(f"something that is not a plain file: {odd[0][5].decode('utf-8', 'replace')[:80]}"))
        if len(rows) > MOST_FILES or sum(int(r[4]) for r in rows) > MOST_BYTES:
            raise Stop(broken.format("it is far too large"))
        code, out, _ = self.git(repo, "cat-file", "--batch", input=b"".join(r[3] + b"\n" for r in rows))
        files, at = {}, 0
        for r in rows:
            head = b"%s blob %s\n" % (r[3], r[4])
            start, end = at + len(head), at + len(head) + int(r[4])
            if out[at:start] != head or out[end:end + 1] != b"\n":
                raise Stop(broken.format("it cannot be read"))
            files[r[5].decode("utf-8", "replace")] = out[start:end]
            at = end + 1
        return files


    def signed(self, data, signature):
        folder, signers = self.scratch(), self.home / "allowed_signers"
        (folder / "sig").write_bytes(signature)
        try:
            who = next(line for line in signers.read_text(encoding="utf-8").splitlines() if line.strip() and line[0] != "#").split()[0]
        except (OSError, StopIteration) as e:
            raise Stop("The key that new versions are checked with is missing. Run the setup again. Nothing was changed.") from e
        return self.run([self.git_folder()[1] / "ssh-keygen.exe", "-Y", "verify", "-f", signers, "-I", who, "-n", SIGNED_FOR,
                         "-s", folder / "sig"], 60, input=data)[0] == 0

    def verify(self, files):
        self.open()
        try:
            floors = [json.loads((self.home / "latest-version.json").read_text(encoding="utf-8-sig"))]
        except (OSError, ValueError) as e:
            raise Stop("The updater does not know which version it may not go below. Run the setup again. Nothing was changed.") from e
        if self.note.get("highest"):
            floors.append(self.note["highest"])
        new = check(files, self.signed, floors)
        self.note["highest"] = {"number": new.number, "sha256": new.sha256}
        self.save()
        return new

    def newest(self):
        self.open()
        return self.verify(self.fetch())

    def keep(self, new):
        there = self.home / "versions" / new.number
        if self.kept(new.number, new.sha256):
            return
        temp = self.scratch() / "new"
        for name, data in new.files.items():
            write(temp / name, data)
        clear(self.home / "versions")
        S.move(temp, there)

    def kept(self, number, sha256):
        there = self.home / "versions" / number
        try:
            files = {f.relative_to(there).as_posix(): f.read_bytes() for f in there.rglob("*") if f.is_file()}
            found = check(files, self.signed)
        except (OSError, Stop):
            return None
        return found if found.sha256 == sha256 else None


    def record(self):
        return S.read_for_install(self.live)

    def set_in(self, new):
        if S.identity(self.live) != new.set or S.cut_short(self.record()):
            return False
        return all(self.same(self.live / n[len("t3-split/"):], data) for n, data in new.files.items() if n.startswith("t3-split/"))

    def bar_in(self, new):
        return all(self.same(self.home.parent / n, new.files[n]) for n in BAR)

    @staticmethod
    def same(file, data):
        try:
            return plain(P.patiently(file.read_bytes)) == plain(data)
        except FileNotFoundError:
            return False

    def needed(self, new):
        if not self.set_in(new):
            return "all"
        if self.patched() != "in" or (self.note.get("good") or {}).get("set") != new.set:
            return "patch"
        return "nothing" if self.bar_in(new) else "usage"

    def report(self):
        try:
            d = P.read_json(self.live / "started.json")
            parts = d.get("parts") if isinstance(d.get("parts"), dict) else {}
            return {**d, "time": S.when(d["at"]), "parts": {n: why is True or str(why) for n, why in parts.items()}}
        except (P.Held, KeyError, ValueError, AttributeError):
            return None

    @staticmethod
    def dead(report):
        parts = report["parts"]
        return {n: parts.get(n, "not named") for n in dict.fromkeys((*PARTS, *parts)) if parts.get(n) is not True}

    def label(self):
        return self.record().get("label") or "the version before"


    def closed(self, ask="Finish your replies, then quit T3 with Ctrl+Q."):
        calm = 0
        while calm < 2:
            running, busy = P.t3_running(), P.update_busy()
            if running is False and not busy:
                calm += 1
            else:
                calm = 0
                self.say(ask if running else "T3 is installing an update. Waiting until that is done." if running is False and "could not be read" not in busy
                         else "Windows does not say whether T3 is open. Waiting.")
            time.sleep(self.POLL / 2)

    def free(self):
        if not self.live.is_dir():
            return
        until = time.monotonic() + self.PATIENCE
        while True:
            try:
                for lock in S.take_locks(self.live, 0):
                    lock.close()
                return
            except S.Refused:
                if time.monotonic() > until:
                    raise Stop(f"Another run of the add-on's installer does not finish. {CLICK} in a few minutes.", self.halfway()) from None
                self.say("Another run of the add-on's installer is at work. Waiting for it.")
                time.sleep(self.POLL)

    def halfway(self):
        return 2 if self.note and self.way else 1

    def patiently(self, action, done):
        until, tries = time.monotonic() + self.PATIENCE, 0
        while True:
            code = action()
            if done(code):
                return code
            if P.t3_running():
                self.closed("T3 is open. Quit it with Ctrl+Q, so that the add-on can go on.")
                until = time.monotonic() + self.PATIENCE
                continue
            busy = P.update_busy()
            if code in (11, 12, 14) or busy:
                self.say("T3 is installing an update. Waiting until that is done." if busy else
                         "Another run of the add-on's installer is at work. Waiting for it.")
                if time.monotonic() > until:
                    return None
            else:
                tries += 1
                if tries > 1:
                    return code
                self.say("That did not work yet. Trying once more.")
            time.sleep(self.POLL * 3)


    def open_t3(self):
        while True:
            self.free()
            lock = P.try_lock(self.live / "patch.lock") if self.live.is_dir() else None
            try:
                if lock or not self.live.is_dir():
                    if P.t3_running():
                        return None
                    if P.t3_running() is False and not P.update_busy():
                        exe = P._find_exe()
                        if not exe.is_file():
                            raise Stop("T3 is not where it should be. Install T3 again; your chats stay.", self.halfway())
                        self.say("Opening T3...")
                        env = {n: v for n, v in {**os.environ, **fresh_path()}.items() if not n.upper().startswith("PYTHON")}
                        return subprocess.Popen([str(exe)], cwd=exe.parent, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                                stderr=subprocess.DEVNULL, creationflags=subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP).pid
            finally:
                if lock:
                    lock.close()
            self.closed()
            time.sleep(self.POLL)

    def quit_by_hand(self, pids):
        for name in ("launch.old.log", "launch.log"):
            try:
                lines = (self.live / name).read_text(encoding="utf-8", errors="replace").splitlines()
            except OSError:
                continue
            for line in lines:
                try:
                    d = json.loads(line)
                    if d.get("pid") in pids and (d.get("quit") or d.get("willQuit")) and S.when(d["at"]) > self.way["after"]:
                        return True
                except (ValueError, KeyError, AttributeError):
                    continue
        return False

    def watch(self, whole):
        set_, seen, gone = S.identity(self.live), set(), 0
        while True:
            r = self.report()
            named = r and (r.get("set") == set_ or not whole and r.get("set") is None)
            if named and r["time"] > self.way["after"] and not (whole and r.get("waiting")):
                return r, ""
            if self.way.get("installed") and whole and self.record().get("set") != self.way["set"]:
                return None, "T3 did not start with it"
            pids = P.t3_pids()
            if pids is None:
                self.say("Windows does not say whether T3 is open. Waiting.")
            elif not pids:
                gone += 1
                if seen and gone < 4:
                    time.sleep(self.POLL / 2)
                    continue
                if seen and self.quit_by_hand(seen):
                    raise Stop(f"T3 was quit before it had started fully. {CLICK} to go on.", 2)
                if seen:
                    if self.way.get("stopped"):
                        return None, "T3 stopped by itself right after it was opened, twice"
                    self.to(self.way["step"], stopped=True)
                    self.say("T3 stopped by itself. Opening it once more.")
                if self.patched() == "shipped":
                    return "patch", ""
                opened, gone = self.open_t3(), 0
                seen = {opened} - {None}
                if seen:
                    self.say("Waiting until T3 has started. This can take a few minutes.")
            else:
                gone = 0
                born = {pid: P.started_at(pid) for pid in pids}
                if any(b is not None and b <= self.way["after"] for b in born.values()):
                    self.closed("T3 was opened too early. Quit it with Ctrl+Q; it is then opened again.")
                    seen = set()
                    continue
                self.say("Waiting until T3 has started. This can take a few minutes.")
                seen |= pids
                if time.time() - min(filter(None, born.values()), default=time.time()) > self.WATCH:
                    if self.patched() == "shipped":
                        self.closed("T3 was updated meanwhile. Quit it with Ctrl+Q, so that the add-on can go in again.")
                        return "patch", ""
                    return None, f"T3 did not say within {max(1, round(self.WATCH / 60))} minutes that it started with it"
            time.sleep(self.POLL)


    def install(self, new):
        self.open()
        need = self.needed(new)
        self.log(f"version {new.number}: needed: {need}")
        if need == "nothing":
            self.say(f"You have the newest version of the add-on, {new.number}. Nothing to do.")
            return 0
        if need == "usage":
            self.usage(new)
            self.say(f"Version {new.number} is in. Only the usage bar changed, so T3 can stay open.")
            return 0
        first = not self.note.get("good")
        if first and not self.before_patch:
            raise Stop('The first setup is not finished. Open "Set up T3 add-on" again. Nothing was changed.')
        if bad := self.failed(new.sha256):
            self.say(f"Version {new.number} is the newest one, but it did not work on this PC: {bad['why']}.")
            if not (self._ask and self._ask("Try this version again?")):
                self.say(f"Nothing was changed. {CLICK} when there is a newer version.")
                return 1
        self.keep(new)
        P.EXE = P._find_exe()
        rel = P.release() or ""
        if new.t3 and rel and new.t3 != rel.rpartition("/")[2]:
            self.say(f"Note: this version was tested with T3 {new.t3}. This PC has T3 {rel.rpartition('/')[2]}. It is put back if it does not work.")
        if need == "patch":
            self.say(f"Version {new.number} is on this PC, but " + ("its start was never checked." if self.patched() == "in" else "T3 runs without it or with an older part of it."))
        else:
            self.say(f"Version {new.number} is ready.")
        self.closed()
        self.free()
        need = self.needed(new)
        if need in ("nothing", "usage"):
            self.usage(new)
            self.say(f"Version {new.number} is in. You can open T3 again.")
            return 0
        self.note["under_way"] = {
            "number": new.number, "sha256": new.sha256, "set": new.set, "first": first,
            "shipped": self.was_shipped(), "off": self.off_for_good(), "installed": False, "after": time.time(), "parts": self.good_parts()}
        self.to("install" if need == "all" else "patch")
        return self.go_on()

    def go_on(self):
        while self.way:
            getattr(self, "step_" + self.way["step"])()
        return self.result

    def end(self, text, code):
        self.note["under_way"], self.result = None, code
        self.save()
        self.say(text)

    def step_install(self):
        way, new = self.way, self.kept(self.way["number"], self.way["sha256"])
        self.closed()
        self.free()
        if not new:
            self.note["under_way"] = None
            self.save()
            raise Stop(f"The copy of version {way['number']} on this PC is not whole. {CLICK}, and it is fetched again.")
        self.say(f"Putting version {way['number']} in...")
        code = 0 if self.set_in(new) else self.own("addon_set.py", "install", "--from", self.home / "versions" / new.number / "t3-split",
                                                   "--live", self.live, "--label", new.number, "--again", *([] if (self.live / S.LOADER).exists() else ["--new"]))
        if code == 0 and self.set_in(new):
            return self.to("patch", installed=True, after=S.when(self.record()["at"]))
        if P.t3_running():
            return self.closed("T3 was opened too early. Quit it with Ctrl+Q, so that the new version can go in.")
        if S.cut_short(self.record()):
            return self.to("undo", installed=True, failed=False, why="its files could not all be put in place")
        self.note["under_way"] = None
        self.save()
        raise Stop(f"Version {way['number']} could not be put in, and everything is as it was. You can open T3. {CLICK} later.")

    def step_patch(self):
        way = self.way
        if way["first"] and not self.before_patch:
            raise Stop('The first setup is not finished. Open "Set up T3 add-on" again.', 2)
        if self.taken_out():
            return
        if way["first"] and self.patched() not in ("in", "older") and not self.ship():
            raise Stop(f"T3 could not be made ready for the add-on, so nothing went into it. {CLICK} in a few minutes.", 2)
        if self.before_patch:
            self.before_patch()
        self.say("Putting it into T3. This can take a minute...")
        there, began = self.patched() == "in", 0

        def put():
            nonlocal began
            began = time.time()
            return self.put_patch()
        if self.patiently(put, lambda code: code == 0) == 0:
            return self.to("start", after=way["after"] if there and way["installed"] else began)
        self.to("undo", failed=False, why="it could not be put into this T3")

    def put_patch(self):
        code = self.patcher("--on")
        return code if code != 0 or self.patched() == "in" else 11 if P.t3_running() else 1

    def taken_out(self):
        if not self.way["installed"] or self.record().get("set") == self.way["set"]:
            return False
        self.to("undo", failed=True, why="T3 did not start with it")
        return True

    def step_start(self):
        way = self.way
        if self.taken_out():
            return
        report, why = self.watch(whole=True)
        if report == "patch":
            if way.get("again", 0) >= 2:
                return self.to("undo", failed=False, why="T3's program file kept changing")
            return self.to("patch", again=way.get("again", 0) + 1)
        if report is None:
            return self.to("undo", failed=True, why=why, silent=True)
        before, dead = way["parts"], self.dead(report)
        if bad := [n for n in dead if before is None or before.get(n) is True]:
            why = f"a part of it did not start ({', '.join(bad)})"
            if way.get("second"):
                return self.to("undo", failed=True, why=why)
            self.say(f"T3 started, but {why}. That can be a slow first start, so T3 is started once more.")
            self.closed("Quit T3 with Ctrl+Q. It is then opened again.")
            return self.to("start", second=True, after=time.time())
        if dead:
            self.say(f"This did not work before the update and still does not: {', '.join(dead)}. The rest works, so the new version stays.")
        self.note["good"] = {"number": way["number"], "set": way["set"], "parts": report["parts"]}
        self.to("usage")

    def confirm(self):
        self.free()
        try:
            locks = S.take_locks(self.live, 5)
        except S.Refused:
            return
        try:
            if S.unproven(self.live, record := self.record()):
                S.confirm(self.live, record)
        finally:
            for lock in locks:
                lock.close()

    def step_usage(self):
        self.confirm()
        way, new = self.way, self.kept(self.way["number"], self.way["sha256"])
        late = ""
        try:
            if new:
                self.usage(new)
        except Stop:
            new = None
        if not new:
            late = f" The usage bar's files could not be replaced. {CLICK} later for those."
        self.note["failed"] = [f for f in self.note.get("failed", []) if f["sha256"] != way["sha256"]]
        self.end(f"Done. Version {way['number']} of the add-on is in and works.{'' if P.t3_running() else ' You can open T3.'}{late}", 0)

    def usage(self, new):
        try:
            for name in BAR:
                file, temp = self.home.parent / name, self.home.parent / (name + ".new")
                if self.same(file, new.files[name]):
                    continue
                if file.exists():
                    S.copy(file, self.home / "usage before" / file.name)
                write(temp, new.files[name])
                S.move(temp, file)
        except OSError as e:
            self.log(f"the usage bar's files: {e}")
            raise Stop(f"The usage bar's files are in use, so they were not all replaced. {CLICK} in a few minutes.") from e

    def verdict(self):
        way = self.way
        return f"Version {way['number']} {'does not work here' if way['failed'] else 'did not go in'}: {way['why']}."

    def step_undo(self):
        way = self.way
        if way["failed"] and not self.failed(way["sha256"]):
            self.note["failed"] = [*self.note.get("failed", []), {"number": way["number"], "sha256": way["sha256"], "why": way["why"], "at": S.stamp()}][-20:]
            self.save()
        self.say(self.verdict())
        self.closed("Quit T3 with Ctrl+Q. T3 is then put back as it was before.")
        code = 0
        if way["installed"]:
            code = self.back("--expect", way["set"], *([] if way["failed"] else ["--not-failed"]))
            if code not in (0, 4, 5):
                raise Stop(f"The version before could not be put back yet. {CLICK} in a few minutes.", 2)
        same = way.get("silent") and not way["installed"]
        self.to("ship" if way["first"] or way["shipped"] or code == 5 or same else "restore")

    def back(self, *options):
        def once():
            self.free()
            return self.own("addon_set.py", "back", "--live", self.live, *options)
        return self.patiently(once, lambda code: code in (0, 4, 5))

    def step_restore(self):
        self.closed("Quit T3 with Ctrl+Q. T3 is then put back as it was before.")
        self.say("Putting T3 back as it was before...")
        began = time.time()
        code = self.patiently(self.put_patch, lambda code: code == 0)
        if code == 0 or self.patched() in ("in", "older"):
            return self.to("restart", after=began, stopped=False)
        self.to("ship")

    def step_restart(self):
        report, why = self.watch(whole=False)
        if report == "patch":
            return self.to("restore")
        if report is None:
            self.log(f"the version before: {why}")
            self.say("The version before does not start either.")
            return self.to("ship")
        self.confirm()
        if not self.way["installed"]:
            return self.finish_back("T3 runs with it as far as it works.")
        self.finish_back(f"T3 works again with {'version ' if self.label()[:1].isdigit() else ''}{self.label()}.{'' if P.t3_running() else ' You can open T3.'}")

    def step_ship(self):
        self.closed("Quit T3 with Ctrl+Q. T3 is then put back as it was shipped, without the add-on.")
        if not self.ship(*([] if self.way["failed"] or self.way.get("off") or self.way["first"] else ["--this-release"])):
            raise Stop("T3's own program file could not be put back. Install T3 again from its website; your chats stay. "
                       f"After that, {CLICK[0].lower()}{CLICK[1:]}.", 2)
        self.open_t3()
        self.finish_back("T3 runs without the add-on for now. Your chats are all there.")

    def finish_back(self, now):
        way = self.way
        after = f"{CLICK} when there is a newer version." if way["failed"] else f"{CLICK} to try it once more."
        self.end(f"{self.verdict()} {now} {after}", 3)

    def ship(self, *limit):
        off = lambda: self.own("patch_t3.py", "--live", self.live, "--off", *limit)
        return self.patiently(off, lambda code: code == 10) == 10 and self.own("patch_t3.py", "--live", self.live, "--status") == 10

    def forget(self, *what):
        self.open()
        if self.note:
            self.note.update(dict.fromkeys(what))
            self.save()

    def put_t3_back(self):
        self.open()
        self.closed()
        if self.live.is_dir():
            self.free()
            if not self.ship():
                return False
        self.forget("under_way")
        return True


    def settle(self):
        if self.way or not S.cut_short(self.record()):
            return
        self.free()
        record = self.record()
        if not S.cut_short(record) or not record.get("set"):
            return
        self.say("An earlier install of the add-on was cut short. That is put right first.")
        self.closed("Quit T3 with Ctrl+Q, so that it can be put right.")
        code = self.back("--expect", record["set"], "--not-failed")
        if code == 5:
            if not self.ship():
                raise Stop("T3's own program file could not be put back. Install T3 again from its website; your chats stay.", 1)
        elif code in (0, 4):
            self.patiently(self.patcher, lambda code: code in (0, 10))
        else:
            raise Stop(f"It could not be put right yet. {CLICK} in a few minutes.")

    def resume(self):
        self.open()
        if not self.way:
            self.settle()
            return None
        self.say(f"Going on with version {self.way['number']}, where the last run stopped.")
        return self.go_on()

    def update(self):
        code = self.resume()
        return self.install(self.newest()) if code is None else code


def fresh_path():
    k, user, adv = (ctypes.WinDLL(n, use_last_error=True) for n in ("kernel32", "userenv", "advapi32"))
    k.GetCurrentProcess.restype = ctypes.c_void_p
    k.CloseHandle.argtypes = [ctypes.c_void_p]
    adv.OpenProcessToken.argtypes = [ctypes.c_void_p, ctypes.c_uint32, ctypes.POINTER(ctypes.c_void_p)]
    user.CreateEnvironmentBlock.argtypes = [ctypes.POINTER(ctypes.c_void_p), ctypes.c_void_p, ctypes.c_int]
    user.DestroyEnvironmentBlock.argtypes = [ctypes.c_void_p]
    token, block, now = ctypes.c_void_p(), ctypes.c_void_p(), {}
    if not adv.OpenProcessToken(k.GetCurrentProcess(), 0x000A, ctypes.byref(token)):
        return {}
    try:
        if not user.CreateEnvironmentBlock(ctypes.byref(block), token, False):
            return {}
        at = block.value
        while text := ctypes.wstring_at(at):
            name, _, value = text[1:].partition("=")
            now[(text[0] + name).upper()] = value
            at += 2 * (len(text.encode("utf-16-le")) // 2 + 1)
        user.DestroyEnvironmentBlock(block)
    finally:
        k.CloseHandle(token)
    have = {n.upper() for n in os.environ} - {"PATH"}
    return {n: v for n, v in now.items() if n not in have and v and not n.startswith("=")}


NUMBER, SUM, STEP = re.compile(r"[0-9]{1,8}(\.[0-9]{1,8}){0,5}"), re.compile("[0-9a-f]{64}"), re.compile("install|patch|start|usage|undo|restore|restart|ship")
VERSION = {"number": NUMBER, "sha256": SUM}
PART = {"any": (bool, str)}
GOOD = {"number": NUMBER, "set": SUM, "parts": PART}
UNDER_WAY = {**VERSION, "set": SUM, "step": STEP, "first": (bool,), "shipped": (bool,), "off": (bool,), "installed": (bool,), "after": (int, float), "parts": PART}
GOING_BACK = {"failed": (bool,), "why": (str,)}


def lacks(value, shape, name="it"):
    if isinstance(shape, re.Pattern):
        return None if isinstance(value, str) and shape.fullmatch(value) else name
    if isinstance(shape, tuple):
        return None if type(value) in shape else name
    if not isinstance(value, dict):
        return name
    if shape is PART:
        return next((f"{name}.{k}" for k, v in value.items() if type(v) not in PART["any"] or v is False), None)
    return next((bad for k, s in shape.items() if (bad := lacks(value.get(k), s, f"{name}.{k}"))), None)


def whole_note(note):
    good, way, failed = note.get("good"), note.get("under_way"), note.get("failed")
    bad = lacks(note, {"highest": VERSION}, "note") or good is not None and lacks(good, GOOD, "good")
    if not bad and way is not None:
        shape = {**UNDER_WAY, **(GOING_BACK if isinstance(way, dict) and way.get("step") in ("undo", "restore", "restart", "ship") else {})}
        if isinstance(way, dict) and "parts" in way and way["parts"] is None:
            del shape["parts"]
        bad = lacks(way, shape, "under_way")
    if not bad and failed is not None:
        bad = "failed" if not isinstance(failed, list) else next((x for f in failed if (x := lacks(f, {**VERSION, "why": (str,)}, "failed"))), None)
    if bad:
        raise ValueError(f"{bad} is missing or damaged")
    return note


def write(file, data):
    file.parent.mkdir(parents=True, exist_ok=True)
    with open(file, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())


def clear(folder):
    def writable(action, path, _error):
        try:
            os.chmod(path, stat.S_IWRITE)
            action(path)
        except OSError:
            pass
    if folder.exists():
        shutil.rmtree(folder, onexc=writable)


def guarded(updater, action):
    try:
        return action()
    except Stop as e:
        updater.say(str(e))
        return e.code
    except KeyboardInterrupt:
        updater.say(f"Stopped. {CLICK} to go on." if updater.halfway() == 2 else "Stopped. Nothing was changed.")
        return updater.halfway()
    except Exception as e:
        updater.log(f"error: {e!r}")
        updater.say(f"Something went wrong: {e}. " + (f"{CLICK} to go on." if updater.halfway() == 2 else "Nothing was changed.")
                    + f" Details are in {updater.home / 'update.log'}.")
        return updater.halfway()
    finally:
        updater.close()


def yes(question):
    try:
        return input(f"{question} Type Y and press Enter, or just press Enter to leave it: ").strip().lower() in ("y", "yes")
    except EOFError:
        return False


def main(args):
    sys.stdout.reconfigure(errors="replace")
    updater = Updater(ask=yes)

    def off():
        if not updater.put_t3_back():
            raise Stop("T3's own program file could not be put back. Install T3 again from its website; your chats stay.")
        updater.say("T3 is as it was shipped. You can open it.")
        return 0
    if args not in ([], ["--off"]):
        print("Use it without options, or with --off")
        return 1
    return guarded(updater, off if args else updater.update)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
