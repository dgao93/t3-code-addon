import json, os, pathlib

def main(limits):
    snapshot = {"limits": limits}
    usage = pathlib.Path(__file__).parent / "usage.json"
    utmp = usage.with_name(f"usage.{os.getpid()}.tmp")
    try:
        utmp.write_text(json.dumps(snapshot), encoding="utf-8")
        os.replace(utmp, usage)
    finally:
        if utmp.exists():
            try:
                utmp.unlink()
            except OSError:
                pass
    return True
