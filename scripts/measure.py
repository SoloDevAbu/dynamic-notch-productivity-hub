"""Linux release comparison only. Run with measure.sh inside an isolated PID namespace."""
import json
import os
from pathlib import Path
import subprocess
import sys
import time


def snapshot(pid):
    entries = {}
    # WebKit helpers can outlive their immediate parents. Include the whole
    # private desktop's WebKit family but exclude Xvfb and D-Bus.
    def collect(path):
        if path in entries:
            return
        try:
            fields = (path / "stat").read_text().split(") ", 1)[1].split()
            ticks = int(fields[11]) + int(fields[12])
            pss = sum(int(line.split()[1]) for line in
                      (path / "smaps_rollup").read_text().splitlines()
                      if line.startswith("Pss:")) / 1024
            entries[path] = (ticks, pss)
            for task in path.glob("task/*/children"):
                for child in task.read_text().split():
                    collect(Path("/proc") / child)
        except FileNotFoundError:
            pass

    collect(Path("/proc") / str(pid))
    for task in Path("/proc").glob("[0-9]*/comm"):
        try:
            if task.read_text().startswith("WebKit"):
                collect(task.parent)
        except FileNotFoundError:
            pass
    return entries


def measure(binary, mode):
    target = "536x370" if mode == "monitor" else "174x30"
    then = time.monotonic()
    app = subprocess.Popen([binary])
    try:
        while True:
            # A transient window can disappear while X11 enumerates it.
            probe = subprocess.run(["xwininfo", "-root", "-tree"], capture_output=True, text=True)
            if probe.returncode == 0 and target in probe.stdout:
                break
            if time.monotonic() - then > 15 or app.poll() is not None:
                raise RuntimeError("Overlay unavailable")
            time.sleep(.02)
        launch = time.monotonic() - then
        time.sleep(4)
        start = snapshot(app.pid)
        t = time.monotonic()
        time.sleep(10)
        end = snapshot(app.pid)
        elapsed = time.monotonic() - t
        if app.poll() is not None or start.keys() != end.keys():
            raise RuntimeError("Process set changed during measurement")
        ticks = sum(end[k][0] - start[k][0] for k in start)
        print(json.dumps(dict(mode=mode, startup_ms=round(launch * 1000), processes=len(end),
                              cpu_percent=round(100 * ticks / os.sysconf("SC_CLK_TCK") / elapsed, 2),
                              pss_mib=round(sum(v[1] for v in end.values()), 1))), flush=True)
    finally:
        if app.poll() is None:
            app.terminate()
            app.wait(timeout=5)
        time.sleep(1)


if os.getenv("NOTCH_BENCH") != "isolated":
    sys.exit("Use scripts/measure.sh")
config = Path("/tmp/data/com.solodevabu.dynamicnotch/preferences.json")
config.parent.mkdir(parents=True, exist_ok=False)
for mode in ["cold", "warm", "monitor"]:
    if mode == "monitor":
        config.write_text(json.dumps({"settings": {"initial": "expanded",
                                                    "defaultWidget": "system", "pinned": True}}))
    measure(sys.argv[1], mode)
