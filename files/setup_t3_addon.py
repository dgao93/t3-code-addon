import csv, ctypes, datetime as dt, hashlib, io, json, os, pathlib, re, shutil, sys, xml.etree.ElementTree as xml
from xml.sax.saxutils import escape

HERE = pathlib.Path(__file__).resolve().parent
FOLDER = HERE.parent
sys.path.insert(0, str(FOLDER / "updater"))
import update_t3_addon as U

S, P, Stop = U.S, U.P, U.Stop
SYSTEM = pathlib.Path(os.environ.get("SystemRoot", r"C:\Windows")) / "System32"
SETUP, REMOVE = 'Open "Set up T3 add-on" again', 'Open "Remove T3 add-on" again'
THEME = "claude-dark"
UPDATER_FILES = ("addon_set.py", "patch_t3.py", "update_t3_addon.py", "Update T3 add-on.cmd", "allowed_signers")
TASKS = {"T3 Split View": ("patch_t3.py", "PT1H", "PT15M"), "T3 Auto Reinstall": ("auto_reinstall.py", "PT1M", "PT30M")}
SHORTCUT = "Update T3 add-on"
SPACE = "{http://schemas.microsoft.com/windows/2004/02/mit/task}"
TASK = """<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <Triggers>
    <TimeTrigger><Repetition><Interval>{every}</Interval><StopAtDurationEnd>false</StopAtDurationEnd></Repetition><StartBoundary>{start}</StartBoundary><Enabled>true</Enabled></TimeTrigger>{logon}
  </Triggers>
  <Principals><Principal id="Author"><UserId>{user}</UserId><LogonType>InteractiveToken</LogonType><RunLevel>LeastPrivilege</RunLevel></Principal></Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy><DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries><StartWhenAvailable>true</StartWhenAvailable><Enabled>true</Enabled><Hidden>true</Hidden>
    <ExecutionTimeLimit>{limit}</ExecutionTimeLimit>
  </Settings>
  <Actions Context="Author"><Exec><Command>{program}</Command><Arguments>{script}</Arguments><WorkingDirectory>{folder}</WorkingDirectory></Exec></Actions>
</Task>
"""
SIDEBAR = "boringSidebarEnabled"
LOGON = "\n    <LogonTrigger><Enabled>true</Enabled><UserId>{user}</UserId></LogonTrigger>"


def beside(file):
    temp = file.with_name(f"{file.name}.t3-addon.new")
    temp.unlink(missing_ok=True)
    return temp


def put(file, data):
    temp = beside(file)
    try:
        if P.patiently(file.read_bytes) == data:
            return False
    except FileNotFoundError:
        pass
    U.write(temp, data)
    S.move(temp, file)
    return True


def forward(path):
    return str(path).replace("\\", "/")



class Unreadable(Exception):
    pass


class Json:
    def __init__(self, file, kind):
        self.file, self.raw, self.copied = file.resolve(), None, False
        beside(self.file)
        try:
            self.raw = P.patiently(self.file.read_bytes)
            text = self.raw.decode("utf-8-sig")
            self.data = json.loads(text) if text.strip() else kind()
        except FileNotFoundError:
            text, self.data = "{\n  }\n", kind()
        except (OSError, ValueError) as e:
            raise Unreadable("it cannot be read") from e
        if not isinstance(self.data, kind):
            raise Unreadable("it does not look as expected")
        self.mark, self.end = (self.raw or b"").startswith(b"\xef\xbb\xbf"), "\r\n" if "\r\n" in text else "\n"
        first = re.search(r"\n([ \t]+)\S", text)
        self.indent = first[1] if first else "  " if "\n" in text or not text.strip("{}[] \t") else None
        self.tail = text[len(text.rstrip()):] if text.strip() else "\n"

    def bytes(self):
        text = json.dumps(self.data, indent=self.indent, ensure_ascii=False, separators=(",", ": ") if self.indent else (",", ":"))
        try:
            return (b"\xef\xbb\xbf" if self.mark else b"") + (text.replace("\n", self.end) + self.tail).encode("utf-8")
        except UnicodeEncodeError as e:
            raise Unreadable("it holds signs that cannot be written back") from e

    def save(self, copies, label):
        data = self.bytes()
        if data == self.raw:
            return
        if self.raw is not None and not self.copied:
            self.copied = True
            U.write(copies / f"{label} {dt.datetime.now():%Y-%m-%d %H%M%S %f}{self.file.suffix}", self.raw)
        if (P.patiently(self.file.read_bytes) if self.file.exists() else None) != self.raw:
            raise Unreadable("another program changed it at the same moment")
        self.file.parent.mkdir(parents=True, exist_ok=True)
        put(self.file, data)
        self.raw = data



class Changes:
    def __init__(self, updater, say, closed, removal=False):
        self.u, self.say, self.closed = updater, say, closed
        self.file, self.copies = updater.home / "setup-record.json", updater.home / "settings before"
        self.home = pathlib.Path.home()
        self.t3, self.claude = self.home / ".t3/userdata", self.home / ".claude"
        self.left = 0
        self.look_too = True
        self.places = {}
        try:
            self.record = P.read_json(self.file)
        except P.Held:
            if not removal:
                raise Stop(f"The list of your earlier settings cannot be read: {self.file}. Nothing was changed.") from None
            os.replace(self.file, self.file.with_name("setup-record damaged.json"))
            self.record, self.left = {}, 1
            say(f"The list of your earlier settings cannot be read, so the settings stay as they are. Copies of them are in {self.copies}. Do not delete the folder {self.u.bar}.")

    def keep(self):
        P.write_json(self.file, self.record)

    def wanted(self, name, now, after):
        old = self.record.get(name)
        ours = bool(old) and bool(now) and now[0] in old["ours"]
        if self.is_right(name, now, after):
            if not old:
                self.record[name] = {"before": now, "ours": [], "done": True}
                self.keep()
            elif not old["done"]:
                self.done(name)
            return False
        self.record[name] = {"before": old["before"] if ours else now, "ours": [*(old["ours"] if ours else []), after], "done": False}
        if name.startswith("key "):
            self.record[name]["places"] = old["places"] if ours else self.places[name]
        self.keep()
        return True

    def done(self, name):
        self.record[name]["done"] = True
        self.keep()

    def let_go(self, name, there="other"):
        what = {"theme file": f"the theme {THEME}", "theme": "T3's theme", "sidebar": "T3's sidebar"}.get(name, "a key of T3")
        if there == "other" and self.record[name]["before"] and any(self.record[name]["before"]):
            where = self.set_aside() if name == "theme file" else self.copies
            self.say(f"You changed {what} after the setup, so it stays as it is." + (f" The one from before the setup is kept here: {where}" if where else ""))
        self.record[name] = {"before": [], "ours": [], "done": True}

    def set_aside(self):
        kept = self.copies / f"{THEME}.json"
        if not kept.exists():
            return None
        aside = self.copies / f"{THEME} from before the setup {dt.datetime.now():%Y-%m-%d %H%M%S %f}.json"
        U.write(aside, kept.read_bytes())
        kept.unlink()
        return aside

    def names(self, whose):
        kinds = {"T3's settings": ("theme", "theme file"), "Claude's settings": ("usage reading",), "T3's sidebar settings": ("sidebar",), "T3's keys": tuple(n for n in self.record if n.startswith("key "))}
        return [n for n in kinds[whose] if self.record.get(n, {}).get("ours")]

    def found(self, name):
        old = self.record[name]
        file = self.theme_file() if name == "theme file" else self.claude / "settings.json" if name == "usage reading" else self.t3 / "client-settings.json" if name == "sidebar" else self.t3 / ("settings.json" if name == "theme" else "keybindings.json")
        if name == "theme file":
            now = [hashlib.sha256(file.read_bytes()).hexdigest()] if file.exists() else []
        elif not file.exists():
            return "gone"
        elif name == "theme":
            now = [n for n in [Json(file, dict).data.get("defaultTheme")] if n]
        elif name == "sidebar":
            now = [v for v in [Json(file, dict).data.get(SIDEBAR)] if v is not None]
        elif name == "usage reading":
            hooks = Json(file, dict).data.get("hooks")
            stops = hooks.get("Stop") if isinstance(hooks, dict) else None
            now = [h for g in (stops if isinstance(stops, list) else []) if isinstance(g, dict) and isinstance(g.get("hooks"), list) for h in g["hooks"] if h in old["ours"]][:1]
        else:
            rules = Json(file, list).data
            now = [r for r in rules if r in old["ours"]] or (old["before"] if all(r in rules for r in old["before"]) else ["other"])
        return "ours" if now and now[0] in old["ours"] else "before" if now == old["before"] else "other"

    def sort_out(self, whose):
        for name in self.names(whose):
            if self.record[name].pop("undoing", None):
                there = self.found(name)
                if there in ("before", "gone"):
                    del self.record[name]
                elif there == "other":
                    self.let_go(name)
                self.keep()


    def theme_file(self):
        return self.t3 / "themes" / f"{THEME}.json"

    def look(self):
        new, file = (HERE / f"{THEME}.json").read_bytes(), self.theme_file()
        beside(file)
        there = file.read_bytes() if file.exists() else None
        now, after = [hashlib.sha256(there).hexdigest()] if there is not None else [], hashlib.sha256(new).hexdigest()
        yield "theme file", now, after, lambda: self.new_theme(there, new)
        if not file.exists():
            return
        settings = Json(self.t3 / "settings.json", dict)
        name = settings.data.get("defaultTheme")
        yield "theme", [name] if name else [], THEME, lambda: self.name_theme(settings, THEME)

    def new_theme(self, there, new):
        if there is not None and [hashlib.sha256(there).hexdigest()] == self.record["theme file"]["before"]:
            kept = self.copies / f"{THEME}.json"
            if kept.exists() and kept.read_bytes() != there:
                self.set_aside()
            U.write(kept, there)
        put(self.theme_file(), new)

    def name_theme(self, settings, name):
        if name:
            settings.data["defaultTheme"] = name
        else:
            settings.data.pop("defaultTheme", None)
        settings.data["defaultThemeSetAt"] = dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")
        settings.save(self.copies, "T3 settings")


    def sidebar(self):
        file = self.t3 / "client-settings.json"
        if not file.exists():
            raise Unreadable('T3 has not written them yet. For the tabs, turn on "Boring sidebar" in T3 under Settings > Labs')
        settings = Json(file, dict)
        if isinstance(settings.data.get("settings"), dict):
            raise Unreadable('they are in an older form. For the tabs, turn on "Boring sidebar" in T3 under Settings > Labs')
        now = [v for v in [settings.data.get(SIDEBAR)] if v is not None]

        def change():
            settings.data[SIDEBAR] = True
            settings.save(self.copies, "T3 sidebar")
        yield "sidebar", now, True, change

    def sidebar_back(self, _names):
        settings, old = Json(self.t3 / "client-settings.json", dict), self.record["sidebar"]
        if settings.data.get(SIDEBAR) in old["ours"]:
            if old["before"]:
                settings.data[SIDEBAR] = old["before"][0]
            else:
                del settings.data[SIDEBAR]
            settings.save(self.copies, "T3 sidebar")


    @staticmethod
    def pressed(rule):
        return re.sub(r"\s", "", str(rule.get("key") or "")).lower().replace("ctrl+", "mod+")

    def keys(self):
        file = self.t3 / "keybindings.json"
        if not file.exists():
            raise Unreadable("T3 has not written them yet. Open T3 once, quit it, and run the setup again")
        settings = Json(file, list)
        rules = settings.data
        for new in json.loads((HERE / "keys.json").read_text(encoding="utf-8")):
            name = f"key {new['key']} {new['command']}"
            old = self.record.get(name)
            if old and (at := self.own_rule(rules, old)) is not None:
                yield name, [rules[at]], new, lambda at=at, new=new: self.put_rules(settings, [at], new)
                continue
            if old and old["done"]:
                continue
            if new in rules:
                yield name, [new], new, None
                continue
            if not any(isinstance(r, dict) and r.get("command") == new["command"] for r in rules):
                self.u.log(f"this T3 does not know the command {new['command']}")
                continue
            same = [i for i, r in enumerate(rules) if isinstance(r, dict) and self.pressed(r) == new["key"]]
            if new["when"] == "false":
                same = [i for i in same if rules[i].get("command") == new["command"]]
            else:
                same = [i for i in same if re.sub(r"\s", "", str(rules[i].get("when") or "")) in ("", "!terminalFocus")][-1:]
            self.places[name] = [[i, rules[i - 1] if i else None] for i in same or [len(rules)]]
            yield name, [rules[i] for i in same], new, lambda same=same, new=new: self.put_rules(settings, same, new)

    @staticmethod
    def own_rule(rules, old):
        found = [i for i, r in enumerate(rules) if r in old["ours"]]
        behind = old["places"][0][1] if found else None
        return max(found, key=lambda i: ((rules[i - 1] if i else None) == behind, i), default=None)

    def put_rules(self, settings, numbers, new):
        rules = settings.data
        at = numbers[0] if numbers else len(rules)
        rules[:] = [*rules[:at], new, *(r for i, r in enumerate(rules) if i >= at and i not in numbers)]
        settings.save(self.copies, "T3 keys")


    def has_claude(self):
        usual = (self.home / "AppData/Roaming/npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe", self.home / ".local/bin/claude.exe")
        return self.claude.is_dir() or any(p.is_file() for p in usual) or bool(shutil.which("claude"))

    def reads_usage(self, command):
        text = re.sub(r"\$HOME|\$\{HOME\}|\$env:USERPROFILE|%USERPROFILE%|(?<![^\s\"])~(?=/)", lambda m: forward(self.home), forward(command), flags=re.I)
        return re.search(rf'(?:^|["\s]){re.escape(forward(self.u.bar / "refresh_usage.py"))}["\']?\s+--spawn\s*$', text, re.I) is not None

    def usage(self):
        if not self.has_claude() or not (self.u.bar / "refresh_usage.py").is_file():
            return
        settings = Json(self.claude / "settings.json", dict)
        hooks = settings.data.setdefault("hooks", {})
        stops = hooks.setdefault("Stop", []) if isinstance(hooks, dict) else None
        if not isinstance(stops, list):
            raise Unreadable("it does not look as expected")
        there = [h for g in stops if isinstance(g, dict) and isinstance(g.get("hooks"), list) for h in g["hooks"] if isinstance(h, dict) and self.reads_usage(h.get("command") or "")]
        ours = (self.record.get("usage reading") or {}).get("ours", [])
        if there and there[0] not in ours:
            yield "usage reading", [dict(there[0])], dict(there[0]), None
            return
        new = {"type": "command", "command": f'"{forward(pathlib.Path(sys.executable).with_name("python.exe"))}" "{forward(self.u.bar / "refresh_usage.py")}" --spawn', "timeout": 10}

        def change():
            if there:
                there[0].clear(), there[0].update(new)
            else:
                stops.append({"hooks": [new]})
            settings.save(self.copies, "Claude settings")
        yield "usage reading", [dict(h) for h in there[:1]], new, change


    def parts(self):
        look = (("T3's settings", self.look), ("T3's keys", self.keys)) if self.look_too else ()
        return (("T3's sidebar settings", self.sidebar), *look, ("Claude's settings", self.usage))

    def is_right(self, name, now, after):
        old = self.record.get(name)
        return now == [after] or bool(old) and old["done"] and not (now and now[0] in old["ours"])

    def make(self):
        for whose, part in self.parts():
            try:
                self.sort_out(whose)
                if not all(self.is_right(name, now, after) for name, now, after, _ in part()):
                    self.closed()
                for name, now, after, change in part():
                    if self.wanted(name, now, after):
                        change()
                        self.done(name)
            except Unreadable as e:
                self.say(f"{whose} were left alone: {e}.")

    def undo(self):
        for whose, back in (("T3's sidebar settings", self.sidebar_back), ("T3's settings", self.look_back), ("T3's keys", self.keys_back), ("Claude's settings", self.usage_back)):
            if self.names(whose):
                self.closed()
                try:
                    self.sort_out(whose)
                    there = {name: self.found(name) for name in self.names(whose)}
                    names = [name for name in there if there[name] == "ours"]
                    for name in there:
                        if name in names:
                            self.record[name]["undoing"] = True
                        elif self.record[name]["done"] and there[name] != "gone":
                            self.let_go(name, there[name])
                        else:
                            del self.record[name]
                    self.keep()
                    if names:
                        back(names)
                except Unreadable as e:
                    self.left += 1
                    self.say(f"{whose} were left alone: {e}.")
                    if whose.startswith("Claude"):
                        self.say(f"As long as that is so, do not delete the folder {self.u.bar}.")
                    continue
                for name in names:
                    del self.record[name]
                self.keep()

    def look_back(self, names):
        beside(self.theme_file())
        if "theme" in names:
            settings, old = Json(self.t3 / "settings.json", dict), self.record["theme"]
            if settings.data.get("defaultTheme") in old["ours"]:
                self.name_theme(settings, old["before"][0] if old["before"] else None)
        if "theme file" in names and self.theme_file().exists():
            file, old, kept = self.theme_file(), self.record["theme file"], self.copies / f"{THEME}.json"
            if hashlib.sha256(file.read_bytes()).hexdigest() in old["ours"]:
                if old["before"] and kept.exists():
                    put(file, kept.read_bytes())
                else:
                    file.unlink()
        kept = self.copies / f"{THEME}.json"
        if kept.exists() and self.theme_file().exists() and self.theme_file().read_bytes() == kept.read_bytes():
            kept.unlink()

    def keys_back(self, names):
        file = self.t3 / "keybindings.json"
        if not file.exists():
            return
        settings = Json(file, list)
        rules = settings.data
        for name in reversed(names):
            old = self.record[name]
            at = self.own_rule(rules, old)
            if at is None:
                continue
            del rules[at]
            moved = at - old["places"][0][0]
            for i, (rule, (number, behind)) in enumerate(zip(old["before"], old["places"])):
                number += moved
                if i and rules[number - 1:number] != [behind]:
                    after = [n + 1 for n, r in enumerate(rules) if r == behind]
                    number = min(after, key=lambda n: abs(n - number)) if after else at
                rules.insert(number, rule)
                at = number + 1
        settings.save(self.copies, "T3 keys")

    def usage_back(self, _names):
        settings, old = Json(self.claude / "settings.json", dict), self.record["usage reading"]
        hooks = settings.data.get("hooks")
        stops = hooks.get("Stop") if isinstance(hooks, dict) else None
        for group in stops if isinstance(stops, list) else []:
            own = group.get("hooks") if isinstance(group, dict) else None
            found = [h for h in own if h in old["ours"]] if isinstance(own, list) else []
            if found:
                own.remove(found[0])
                if not own:
                    del stops[next(i for i, g in enumerate(stops) if g is group)]
                    if not stops:
                        del hooks["Stop"]
                        if not hooks:
                            del settings.data["hooks"]
                return settings.save(self.copies, "Claude settings")



def make_shortcut(file, target):
    class Guid(ctypes.Structure):
        _fields_ = [("a", ctypes.c_uint32), ("b", ctypes.c_uint16), ("c", ctypes.c_uint16), ("d", ctypes.c_ubyte * 8)]
    shell = lambda a, b=0: Guid(a, b, 0, (ctypes.c_ubyte * 8)(0xC0, 0, 0, 0, 0, 0, 0, 0x46))
    ole, it, saver = ctypes.OleDLL("ole32"), ctypes.c_void_p(), ctypes.c_void_p()

    def call(thing, number, *values, types=(), back=ctypes.HRESULT):
        table = ctypes.cast(ctypes.cast(thing, ctypes.POINTER(ctypes.c_void_p))[0], ctypes.POINTER(ctypes.c_void_p))
        return ctypes.WINFUNCTYPE(back, ctypes.c_void_p, *types)(table[number])(thing, *values)
    text = [ctypes.c_wchar_p]
    ole.CoInitialize(None)
    try:
        ole.CoCreateInstance(ctypes.byref(shell(0x00021401)), None, 1, ctypes.byref(shell(0x000214F9)), ctypes.byref(it))
        call(it, 20, str(target), types=text)
        call(it, 9, str(target.parent), types=text)
        call(it, 7, "Looks for a newer version of the T3 add-on", types=text)
        call(it, 0, ctypes.byref(shell(0x0000010B)), ctypes.byref(saver), types=[ctypes.c_void_p, ctypes.c_void_p])
        file.parent.mkdir(parents=True, exist_ok=True)
        call(saver, 6, str(file), 1, types=[ctypes.c_wchar_p, ctypes.c_int])
    finally:
        for thing in (saver, it):
            if thing:
                call(thing, 2, back=ctypes.c_ulong)
        ole.CoUninitialize()



class Setup:
    SCHTASKS, WHOAMI = [SYSTEM / "schtasks.exe"], [SYSTEM / "whoami.exe"]
    WINGET = None

    def __init__(self, home=None, say=None, ask=None, choose=None):
        self.home = pathlib.Path(home or pathlib.Path.home() / ".startup-helpers/t3-addon-updater")
        self.choose = choose or typed
        self.u = U.Updater(self.home, say, ask, self.before_patch)
        self.say, self.changes, self.user = self.u.say, None, None

    def step(self, number, text):
        self.say(f"\nStep {number} of 5: {text}")


    def whole_folder(self):
        needed = [FOLDER / "latest-version.json", HERE / "keys.json", HERE / f"{THEME}.json", *(FOLDER / "updater" / n for n in UPDATER_FILES)]
        if gone := [f for f in needed if not f.is_file()]:
            raise Stop(f"The setup folder is not complete: {gone[0].name} is missing. Copy the whole folder again. Nothing was changed.")
        try:
            self.latest = json.loads((FOLDER / "latest-version.json").read_text(encoding="utf-8-sig"))
            number = U.as_numbers(self.latest["number"])
        except (ValueError, KeyError, TypeError) as e:
            raise Stop("The setup folder is damaged. Copy the whole folder again. Nothing was changed.") from e
        try:
            before = json.loads((self.home / "latest-version.json").read_text(encoding="utf-8-sig"))["number"]
        except (OSError, ValueError, KeyError, TypeError):
            return
        if number < U.as_numbers(before):
            raise Stop(f"This setup folder is older than the one that was used here before. Use the newer one, made for version {before} or later. Nothing was changed.")

    def look_for_t3(self):
        P.EXE = P._find_exe()
        if not P.EXE.is_file():
            raise Stop('T3 Code is not on this PC yet. Install it from its website, open it once and sign in. Then open "Set up T3 add-on" again. Nothing was changed.')
        if not (pathlib.Path.home() / ".t3/userdata").is_dir():
            raise Stop('T3 Code was never opened on this PC. Open it once and sign in. Then open "Set up T3 add-on" again. Nothing was changed.')
        self.say(f"Found {P.EXE.stem}.")

    def place_updater(self):
        self.same_signer()
        for name in ("latest-version.json", *UPDATER_FILES):
            put(self.home / name, (FOLDER / ("" if name == "latest-version.json" else "updater") / name).read_bytes())
        self.python_txt(self.home / "python.txt")

    def same_signer(self):
        if not self.settings().get("set"):
            return
        keys = []
        for file in (self.home / "allowed_signers", FOLDER / "updater/allowed_signers"):
            try:
                keys.append(re.search(r"^[^#\s].*\b(ssh-ed25519 [A-Za-z0-9+/=]{60,})", file.read_text(encoding="utf-8"), re.M))
            except (OSError, UnicodeDecodeError):
                return
        if all(keys) and keys[0][1] != keys[1][1]:
            raise Stop("This setup folder has another signing key than the one this PC knows, so it was not used. Look whether it is from "
                       'the right page. If it is, open "Remove T3 add-on" and set it up again. Nothing was changed.')

    @staticmethod
    def python_txt(file):
        path = str(pathlib.Path(sys.executable).with_name("python.exe"))
        put(file, path.encode("ascii" if path.isascii() else "utf-8"))

    def settings(self, **change):
        try:
            old = json.loads((self.home / "settings.json").read_text(encoding="utf-8-sig"))
        except (OSError, ValueError):
            old = {}
        new = {**(old if isinstance(old, dict) else {}), **change}
        put(self.home / "settings.json", (json.dumps(new, indent=1) + "\n").encode())
        return new

    def install_program(self, what, name, site):
        self.say(f"{what} is missing. Installing it. This can take a few minutes, and Windows may ask for permission...")
        alias = pathlib.Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft/WindowsApps/winget.exe"
        winget = self.WINGET or ([alias] if os.path.lexists(alias) else [w] if (w := shutil.which("winget")) else None)
        if winget:
            try:
                self.u.run([*winget, "install", "--exact", "--id", name, "--source", "winget", "--silent", "--accept-package-agreements", "--accept-source-agreements"], 1800)
            except OSError as e:
                self.u.log(f"winget: {e}")
        self.missing = f"{what} could not be installed. Install it from {site}. Then {SETUP[0].lower()}{SETUP[1:]}."

    def programs(self):
        if not self.node():
            self.install_program("Node", "OpenJS.NodeJS.LTS", "nodejs.org")
            if not self.node():
                raise Stop(self.missing)
        if not self.git():
            self.install_program("Git", "Git.Git", "git-scm.com")
            if not self.git():
                raise Stop(self.missing)

    def node(self):
        npx = pathlib.Path(P.npx())
        return npx.is_absolute() and npx.is_file() and (npx.with_name("node.exe").is_file() or shutil.which("node"))

    def git(self):
        for file in (self.settings().get("git"), "", shutil.which("git")):
            if file is not None:
                self.settings(git=file)
                try:
                    self.settings(git=str(self.u.git_folder()[0]))
                    return True
                except Stop:
                    pass
        return False

    def choice(self):
        have = self.settings()
        if "set" not in have and have.get("addresses") and self.changes.record:
            have = self.settings(set="all")
        elif "set" not in have and (self.u.live / "installed.json").is_file():
            have = self.settings(set="all" if any(n.startswith(("theme", "key ")) and r.get("ours") for n, r in self.changes.record.items()) else "simple", set_due=False)
        open_still = not have.get("set") or have.get("set_due")
        while open_still:
            self.say("\nHow do you want to start? The switches can be changed later, in T3.\n"
                     "  1  Simple: split chats, sidebar tabs and the usage bar. Your theme and your key settings are not changed.\n"
                     "     T3's sidebar is set to group chats by project, which the tabs need.\n"
                     "     A few keys do more, such as Ctrl+N. READ ME FIRST names them.\n"
                     "  2  Full: also a dark theme, two changed keys, and more switches turned on, such as an X that only minimizes T3.\n"
                     "The theme and the changed keys come only with 2. To get them later, remove the add-on and set it up again.")
            text = self.choose("Type 1 or 2 and press Enter (Enter alone is 1): ")
            if text is None:
                raise Stop(f"Stopped. {SETUP} to go on.")
            if (text := text.strip()) in ("", "1", "2"):
                have = self.settings(set="all" if text == "2" else "simple", set_due=True)
                open_still = False
        self.changes.look_too = have["set"] == "all"


    def who(self):
        if not self.user:
            _, out, _ = self.u.run([*self.WHOAMI, "/user", "/fo", "csv", "/nh"], 120)
            row = next(csv.reader(io.StringIO(out.decode("utf-8", "replace").strip())), [])
            if len(row) < 2 or not re.fullmatch(r"S-1-[\d-]+", row[1]):
                raise Stop("Windows does not say who is signed in. Restart this PC and try again.", self.u.halfway())
            self.user = row[1]
        return self.user


    def repository(self):
        name = self.latest.get("repository")
        if not isinstance(name, str) or not re.fullmatch(r"[\w.-]+/[\w.-]+", name):
            raise Stop("The setup folder does not say where the add-on is. Get the whole folder again. Nothing was changed.")
        self.settings(addresses=[f"https://github.com/{name}.git"])


    def task(self, name, logon=True):
        script, every, limit = TASKS[name]
        start = (dt.datetime.now() + dt.timedelta(minutes=3)).strftime("%Y-%m-%dT%H:%M:%S")
        return TASK.format(every=every, limit=limit, start=start, user=self.who(), logon=LOGON.format(user=self.who()) if logon else "",
                           program=escape(str(pathlib.Path(sys.executable).with_name("pythonw.exe"))), script=escape(f'"{self.u.live / script}"'), folder=escape(str(self.u.live)))

    @staticmethod
    def essence(text):
        root = xml.fromstring(re.sub(r"^\s*<\?xml[^>]*\?>", "", text))
        get = lambda path: (root.findtext("/".join(SPACE + p for p in path.split("/"))) or "").strip()
        return [get(f"Actions/Exec/{n}") for n in ("Command", "Arguments", "WorkingDirectory")] + [get("Triggers/TimeTrigger/Repetition/Interval"), get("Principals/Principal/UserId"),
                                                                                                  get("Settings/Enabled") or "true", get("Triggers/TimeTrigger/Enabled") or "true"]

    def tasks(self):
        for name in TASKS:
            code, out, _ = self.u.run([*self.SCHTASKS, "/Query", "/TN", name, "/XML"], 60)
            try:
                if code == 0 and self.essence(out.decode("oem", "replace")) == self.essence(self.task(name)):
                    continue
            except xml.ParseError:
                pass
            file = self.u.scratch() / "task.xml"
            for logon in (True, False):
                U.write(file, self.task(name, logon).encode("utf-16"))
                if self.u.run([*self.SCHTASKS, "/Create", "/TN", name, "/XML", file, "/F"], 60)[0] == 0:
                    break
            else:
                raise Stop(f"The background task {name} could not be set up. {SETUP} in a few minutes.", self.u.halfway())

    def quiet(self):
        self.python_txt(self.u.live / "python.txt")
        have, file = self.settings(), self.u.live / "addon-settings.json"
        if have.get("set_due"):
            put(file, (json.dumps({"preset": have["set"]}) + "\n").encode())
            self.settings(set_due=False)

    def before_patch(self):
        if self.u.way and not all((self.u.home.parent / n).is_file() for n in U.BAR):
            if new := self.u.kept(self.u.way["number"], self.u.way["sha256"]):
                self.u.usage(new)
        self.quiet()
        self.tasks()
        self.changes.make()

    def shortcut(self):
        return pathlib.Path(os.environ["APPDATA"]) / "Microsoft/Windows/Start Menu/Programs" / f"{SHORTCUT}.lnk"

    def finish(self):
        opened = P.t3_running()
        self.before_patch()
        if not self.shortcut().exists():
            try:
                make_shortcut(self.shortcut(), self.home / f"{SHORTCUT}.cmd")
            except OSError as e:
                self.u.log(f"the shortcut: {e}")
        if opened and not P.t3_running():
            self.u.open_t3()

    def closed(self):
        self.u.closed("Finish your replies, then quit T3 with Ctrl+Q. A few settings can only be changed while it is closed.")


    def setup(self):
        U.CLICK = SETUP
        self.step(1, "looking at this PC")
        self.whole_folder()
        self.look_for_t3()
        self.home.mkdir(parents=True, exist_ok=True)
        self.u.open()
        self.changes = Changes(self.u, self.say, self.closed)
        self.place_updater()
        self.step(2, "the programs it needs")
        self.programs()
        self.say("Python, Node and Git are there.")
        self.choice()
        code = self.u.resume()
        if code is None:
            self.step(3, "getting the newest version")
            self.repository()
            new = self.u.newest()
            self.say(f"Version {new.number} is here, and it is the real one.")
            self.step(4, "putting the add-on in")
            code = self.u.install(new)
        if code != 0 and self.u.patched() != "in":
            self.say(f'The add-on is not in T3. {SETUP} later, or open "Remove T3 add-on" to take out the rest.')
            return code
        self.step(5, "the last things")
        self.finish()
        if code == 0:
            now = "" if P.t3_running() else " You can open T3."
            self.say(f'All set.{now} For a newer version later, press the Windows key, type "{SHORTCUT}" and press Enter.' if self.shortcut().exists() else
                     f"All set.{now} For a newer version later, open {self.home / SHORTCUT}.cmd")
        return code

    def remove(self):
        U.CLICK = REMOVE
        if not self.home.is_dir():
            self.say("The add-on was not set up on this PC. Nothing to do.")
            return 0
        self.u.open()
        self.changes = Changes(self.u, self.say, self.closed, removal=True)
        for name in ("addon_set.py", "patch_t3.py"):
            if not (self.home / name).is_file():
                put(self.home / name, (FOLDER / "updater" / name).read_bytes())
        self.say("Taking the add-on out. Your chats are not touched.")
        if not P._find_exe().is_file():
            self.say("T3 is not on this PC any more, so there is nothing to put back in it.")
        elif not self.u.put_t3_back():
            raise Stop(f"T3's own program file could not be put back, so nothing else was taken out. Install T3 again from its website; your chats stay. {REMOVE} after that.")
        else:
            self.say("T3 is as it was shipped.")
        self.u.forget("under_way", "good")
        left = [name for name in TASKS if not self.drop_task(name)]
        self.changes.undo()
        self.changes.keep()
        self.settings(set="", set_due=False)
        self.shortcut().unlink(missing_ok=True)
        U.clear(self.home / "work")
        for name in left:
            self.say(f"The background task {name} could not be taken out. It does no harm. {REMOVE} later for that.")
        if left or self.changes.left:
            self.say("The rest is out. You can open T3.")
            return 1
        self.say("Done. The add-on is out, and your own settings are back. You can open T3.\n"
                 "Python, Node and Git stay, and so do the add-on's own files in the folder .startup-helpers in your user folder.")
        return 0

    def drop_task(self, name):
        there = lambda: self.u.run([*self.SCHTASKS, "/Query", "/TN", name], 60)[0] == 0
        return not there() or self.u.run([*self.SCHTASKS, "/Delete", "/TN", name, "/F"], 60)[0] == 0 or not there()


def typed(question):
    try:
        return input(question)
    except EOFError:
        return None


def main(args):
    sys.stdout.reconfigure(errors="replace")
    if args not in ([], ["--remove"]):
        print("Use it without options, or with --remove")
        return 1
    it = Setup(ask=U.yes)
    return U.guarded(it.u, it.remove if args else it.setup)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
