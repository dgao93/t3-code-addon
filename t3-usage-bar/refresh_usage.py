import re, subprocess, datetime as dt, pathlib, sys, os, json, time
HERE = pathlib.Path(__file__).parent
sys.path.insert(0, str(HERE))
import update_bar

def find_claude():
    import shutil
    named = os.environ.get("CLAUDE_CODE_EXECPATH")
    if named and "claude" in pathlib.Path(named).name.lower() and pathlib.Path(named).exists():
        return named
    for p in [pathlib.Path.home() / "AppData/Roaming/npm/node_modules/@anthropic-ai/claude-code/bin/claude.exe",
              pathlib.Path.home() / ".local/bin/claude.exe"]:
        if p.exists():
            return str(p)
    return shutil.which("claude") or named or "claude"

CLAUDE = find_claude()
LOG = HERE / "refresh.log"
WEEK_AHEAD = dt.timedelta(days=8)
CLOCK_SKEW_S = 60

def log(msg):
    try:
        with open(LOG, "a", encoding="utf-8") as f:
            f.write(f"{dt.datetime.now():%Y-%m-%d %H:%M} {msg}\n")
    except OSError:
        pass

def thread_week(now):
    thread = os.environ.get("T3CODE_THREAD_ID", "")
    if not thread:
        return None
    safe = re.sub(r"[^A-Za-z0-9._-]", "-", thread)
    folder = pathlib.Path.home() / ".t3" / "userdata" / "logs" / "provider"
    path = folder / f"events.{safe}.log"
    if len(safe) > 80:
        import hashlib
        short = folder / f"events.{safe[:80]}-{hashlib.sha256(thread.encode()).hexdigest()[:16]}.log"
        if short.is_file():
            path = short
    try:
        with path.open("rb") as f:
            f.seek(max(0, f.seek(0, os.SEEK_END) - 4 * 1024 * 1024))
            lines = f.read().splitlines()
    except OSError:
        return None
    for line in reversed(lines):
        if b'"rate_limit_event"' not in line or len(line) > 65536:
            continue
        try:
            record = json.loads(line[line.index(b"{"):])
            event = record["event"]
            payload = event["payload"]
            if (record["provider"] != "claudeAgent" or event["direction"] != "incoming"
                    or event["stage"] != "decoded" or payload["type"] != "rate_limit_event"):
                continue
            window = payload["rate_limit_info"]["unifiedWindows"]["seven_day"]
            measured = dt.datetime.fromisoformat(payload["written_at"]).timestamp()
            used, reset = window["utilization"], window["resetsAt"]
            if (type(used) in (float, int) and type(reset) in (float, int) and 0 <= used <= 1
                    and -CLOCK_SKEW_S <= now - measured < 6 * 3600
                    and now < reset <= now + WEEK_AHEAD.total_seconds()):
                return dict(source="t3", usedPercent=round(used * 100, 4), resetsAt=round(reset * 1000),
                            measuredAt=int(min(measured, now) * 1000))
        except (ValueError, TypeError, KeyError, OverflowError, OSError, UnicodeError):
            continue
    return None


def read_usage():
    env = {k: v for k, v in os.environ.items() if not k.startswith("T3CODE_")}
    out = subprocess.run([CLAUDE, "-p", "/usage", "--no-session-persistence"], cwd=HERE, env=env, capture_output=True, text=True,
                         encoding="utf-8", errors="replace", timeout=90, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0)).stdout
    rows = {}
    for name, used, reset in re.findall(r"^Current week \(([^)]+)\):\s*(\d+(?:\.\d+)?)% used · resets (.+?) \(", out, re.M):
        if float(used) <= 100:
            rows[name.lower()] = (float(used), reset, name)
    return rows

def parse_reset(text, now):
    fmt = "%b %d, %I:%M%p %Y" if ":" in text else "%b %d, %I%p %Y"
    dates = []
    for year in (now.year - 1, now.year, now.year + 1):
        try:
            dates.append(dt.datetime.strptime(f"{text} {year}", fmt))
        except ValueError:
            pass
    nearest = min(dates, key=lambda t: abs(t - now), default=None)
    if nearest is None or nearest > now + WEEK_AHEAD:
        raise ValueError(f"not a weekly reset: {text}")
    return nearest

def main(token=None, *, native_only=False):
    live_week = thread_week(time.time())
    if native_only and not live_week:
        return False
    try:
        rows = {} if native_only else read_usage()
    except (OSError, subprocess.SubprocessError, UnicodeError, ValueError):
        if not live_week:
            raise
        rows = {}
    now = dt.datetime.now()
    week = rows.get("all models")
    try:
        if week and parse_reset(week[1], now) <= now:
            week = None
    except (ValueError, OverflowError):
        week = None
    if week:
        live_week = None
    elif live_week:
        week = (live_week["usedPercent"], None)
    else:
        log("no current weekly usage read; bar left as is"); return False
    fable = max((row for name, row in rows.items() if name != "all models"), key=lambda row: row[0], default=None)
    tracked = {"week": week}
    if fable:
        tracked["fable"] = fable
    resets = {"week": dt.datetime.fromtimestamp(live_week["resetsAt"] / 1000) if live_week else parse_reset(week[1], now)}
    if fable:
        try:
            resets["fable"] = parse_reset(fable[1], now)
        except (ValueError, OverflowError):
            tracked.pop("fable")
    live = [key for key in tracked if resets[key] > now]
    if "week" not in live:
        log("weekly usage expired; bar left as is"); return False
    limits = {key: {"usedPercent": tracked[key][0], "resetsAt": round(resets[key].timestamp() * 1000),
                    "measuredAt": round(now.timestamp() * 1000)} for key in live}
    if "fable" in limits:
        limits["fable"]["label"] = fable[2]
    if live_week:
        limits["week"] = live_week
    def publish():
        if token is not None:
            try:
                if CLAIM.read_text().strip() != token:
                    return "lost"
            except OSError:
                return "lost"
        now_ms = time.time() * 1000
        try:
            prior = json.loads((HERE / "usage.json").read_text(encoding="utf-8"))["limits"]
        except (OSError, ValueError, KeyError, TypeError):
            prior = {}
        for key in ("week", "fable"):
            try:
                saved = prior[key]
                if (saved["measuredAt"] > limits.get(key, {}).get("measuredAt", 0) and saved["resetsAt"] > now_ms
                        and 0 <= now_ms - saved["measuredAt"] < 6*3600000):
                    limits[key] = saved
            except (KeyError, TypeError):
                pass
        return "ok" if update_bar.main(limits) is True else "failed"
    got = locked(publish, tries=10)
    if got == "lost":
        log("a newer refresh holds the turn; this run's figures were thrown away"); return
    if got != "ok":
        log("bar not written" + (": the lock stayed busy" if got is None else ": usage.json could not be written"))
        return False
    log(f"week {limits['week']['usedPercent']} fable {limits.get('fable', {}).get('usedPercent', 'unknown')}")

STAMP = HERE / "last_run.txt"
CLAIM = HERE / "refresh.claim"
LOCK = HERE / "refresh.lock"
GAP_S = 120

def locked(fn, tries=1):
    import msvcrt
    try:
        fh = open(LOCK, "a+b")
    except OSError:
        return None
    try:
        for i in range(tries):
            try:
                fh.seek(0)
                msvcrt.locking(fh.fileno(), msvcrt.LK_NBLCK, 1)
                break
            except OSError:
                if i == tries - 1:
                    return None
                time.sleep(0.2)
        try:
            return fn()
        finally:
            try:
                fh.seek(0)
                msvcrt.locking(fh.fileno(), msvcrt.LK_UNLCK, 1)
            except OSError:
                pass
    except OSError:
        return None
    finally:
        fh.close()

def claim():
    import uuid
    def take():
        try:
            if time.time() - CLAIM.stat().st_mtime < GAP_S:
                return None
        except FileNotFoundError:
            pass
        token = uuid.uuid4().hex
        tmp = CLAIM.with_name(f"refresh.claim.{os.getpid()}.tmp")
        try:
            tmp.write_text(token)
            os.replace(tmp, CLAIM)
        finally:
            if tmp.exists():
                try:
                    tmp.unlink()
                except OSError:
                    pass
        return token
    return locked(take)

def unclaim(token):
    def release():
        try:
            if token and CLAIM.read_text().strip() == token:
                CLAIM.unlink()
        except OSError:
            pass
    locked(release, tries=10)

def hidden():
    try:
        own = json.loads((HERE.parent / "t3-split" / "addon-settings.json").read_text(encoding="utf-8"))
        return own.get("usageBar") is False or own.get("usage.claudeAgent") is False
    except (OSError, ValueError, AttributeError):
        return False

def spawn():
    if hidden():
        return
    token = claim()
    if not token:
        return
    try:
        STAMP.write_text(dt.datetime.now().isoformat())
    except OSError:
        pass
    if os.environ.get("T3CODE_THREAD_ID"):
        try:
            if main(token, native_only=True) is False:
                log("no native weekly snapshot published; using background refresh")
        except Exception as exc:
            log(f"native refresh failed ({type(exc).__name__}); using background refresh")
    exe = pathlib.Path(sys.executable).with_name("pythonw.exe")
    try:
        subprocess.Popen([str(exe if exe.exists() else sys.executable), str(pathlib.Path(__file__)), "--claim", token],
                         close_fds=True,
                         creationflags=0x00000008 | 0x00000200 | 0x08000000)
    except Exception as e:
        unclaim(token)
        log(f"could not start the refresh: {e!r}")

def work(token):
    for attempt in range(2):
        try:
            if main(token) is not False:
                return
            why = "refresh failed"
        except Exception as e:
            why = f"error: {e!r}"
        log(why + ("; trying once more in 20 s" if attempt == 0 else "; turn given back"))
        if attempt == 0:
            time.sleep(20)
    unclaim(token)

if __name__ == "__main__":
    if "--spawn" in sys.argv:
        spawn(); sys.exit(0)
    token = sys.argv[sys.argv.index("--claim") + 1] if "--claim" in sys.argv[:-1] else None
    work(token)
