import os
import pathlib
import re
import subprocess
import sys
import time

HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import patch_t3 as patch

RECORD = pathlib.Path.home() / '.t3' / 'runtime' / 'desktop-update-install.json'
DISABLED = (HERE / 'auto-reinstall.off', HERE / 'nightly-handoff.off')
NIGHTLY = 'T3 Code (Nightly).exe'
PATCH_SECONDS = 35
OPEN_SECONDS = 1260


def log(message):
    try:
        with (HERE / 'restart.log').open('a', encoding='utf-8') as stream:
            print(time.strftime('%Y-%m-%d %H:%M:%S'), 'nightly handoff:', message, file=stream)
    except OSError:
        pass


def eligible(parent, executable, installer, record):
    target = record.get('targetVersion', '')
    if not re.fullmatch(r'\d+\.\d+\.\d+-nightly\.\d{8}\.\d+', target):
        return False
    if not 0 <= time.time() - record.get('startedAt', 0) / 1000 < 120:
        return False
    if executable != patch.RES.parent / NIGHTLY or executable != patch.EXE or parent != os.getppid():
        return False
    if installer != patch.UPDATER / 'pending' / f'T3-Code-{target}-x64.exe' or not installer.is_file():
        return False
    current = record.get('fromVersion')
    return (current and target != current and (patch.release() or '').endswith('/' + current)
            and not any(flag.exists() for flag in DISABLED) and not patch.mod_off(patch.load_state(), target)
            and not patch.update_busy())


def wait_for_install(parent, installer, record):
    deadline = time.monotonic() + 240
    target = record['targetVersion']
    observed = False
    closed = False
    stable = None
    while time.monotonic() < deadline:
        signature = None
        try:
            snapshot = patch._snapshot(paths=False, parents=True)
            if any(owner == parent and name.lower() == installer.name.lower() for pid, name, owner in snapshot):
                observed = True
            active = any(name.lower() == NIGHTLY.lower() for pid, name, owner in snapshot)
            if active and closed:
                return None
            closed = not active
            if closed and not patch.update_busy():
                version = (patch.release() or '').split('/')[-1]
                if version == target or (observed and version == record['fromVersion']):
                    stat = patch.ASAR.stat()
                    signature = (version, stat.st_size, stat.st_mtime_ns)
        except OSError:
            pass
        if signature and signature == stable:
            return signature[0]
        stable = signature
        time.sleep(1 if signature else 0.25)
    return None


def blocked(record, version):
    running = patch.t3_running()
    if running:
        return True, 'T3 is already open'
    try:
        if patch.read_json(RECORD) != record:
            return True, 'the update record changed'
    except patch.Held as error:
        return False, str(error)
    release = patch.release()
    if release and not release.endswith('/' + version):
        return True, 'another T3 version is installed'
    if running is None or not release:
        return False, "the process list or T3's release could not be read"
    busy = patch.update_busy()
    if busy:
        return False, busy
    if not patch.asar_whole(patch.ASAR):
        return False, "T3's program file is not whole"
    return None


def mod_in_place():
    try:
        return patch.current_build(patch.ASAR)
    except OSError:
        return False


def run_patcher(version):
    try:
        result = subprocess.run([sys.executable, '-B', str(HERE / 'patch_t3.py')], cwd=HERE,
                                env={**os.environ, 'npm_config_offline': 'true', 'T3_NIGHTLY_OFFLINE_PATCH': '1'},
                                timeout=PATCH_SECONDS, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                                stderr=subprocess.DEVNULL, creationflags=patch.NO_WINDOW)
    except (OSError, subprocess.TimeoutExpired) as error:
        log(f'patch unavailable: {error}')
        return True
    log(f'{version}: patcher exit {result.returncode}')
    return result.returncode != patch.RC['busy']


def open_t3(record, version):
    deadline = time.monotonic() + OPEN_SECONDS
    tried = version != record['targetVersion'] or any(flag.exists() for flag in DISABLED)
    said = None
    while True:
        missing = False
        try:
            locked = patch.take_lock()
            why = blocked(record, version)
            if not why and locked:
                missing = not tried and not mod_in_place()
                if not missing:
                    subprocess.Popen([str(patch.EXE), '--updated'], cwd=patch.EXE.parent, close_fds=True,
                                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    log(f'relaunched {version} once')
                    return
        except OSError as error:
            why = False, f'T3 could not be started ({error})'
        finally:
            patch.drop_lock()
        if missing and run_patcher(version):
            tried = True
            deadline = time.monotonic() + OPEN_SECONDS
            continue
        final, reason = why or (False, 'another patcher run is working')
        if final or time.monotonic() >= deadline:
            log(f'skipped relaunch: {reason}')
            return
        if reason != said:
            log(f'waiting to open T3: {reason}')
            said = reason
        time.sleep(0.5)


def handoff(parent, installer, record):
    version = wait_for_install(parent, installer, record)
    if version:
        open_t3(record, version)
    else:
        log('stopped: T3 reopened, or installation was not confirmed')


def main():
    parent, executable, installer, *more = sys.argv[1:]
    parent = int(parent)
    installer = pathlib.Path(installer)
    record = patch.read_json(RECORD)
    if not eligible(parent, pathlib.Path(executable), installer, record):
        log('not an eligible update; native relaunch retained')
        return
    print('ready', flush=True)
    if sys.stdin.readline().strip() == 'go':
        if 'armed' in more:
            print('armed', flush=True)
        log(f"waiting for {record['targetVersion']}")
        handoff(parent, installer, record)


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        log(f'stopped: {error}')
