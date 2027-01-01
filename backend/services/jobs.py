"""The queue. Conversions and videos run one at a time, in the order they came."""

import os
import re
import shutil
import sys
import threading
import time
import traceback

from .problems import Problem
from .runner import Runner


ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


def tidy(log, lines=14, width=240):
    """The end of a log, for a person: the final error first, no long dumps."""
    kept = []
    for line in log.splitlines():
        line = "".join(c for c in ANSI.sub("", line) if c.isprintable()).rstrip()
        if line:
            kept.append(line if len(line) <= width else f"{line[:width]}…")
    error = next((i for i in reversed(range(len(kept))) if kept[i].startswith("ERROR:")), None)
    first = [kept.pop(error)] if error is not None else []
    return "\n".join(first + kept[-lines:])


class Jobs:
    def __init__(self, cwd):
        self.cwd = cwd
        self.jobs = {}
        self.order = []        # ids waiting
        self.running = None    # (id, runner)
        self.stopping = False
        self.cv = threading.Condition()
        threading.Thread(target=self._work, daemon=True).start()

    def add(self, kind, title, work, song=None, folder=None):
        """`work(runner, progress)` does the job and returns what to add to it.
        `folder` holds the file it needs, kept so that a failed job can be retried."""
        jid = os.urandom(8).hex()
        with self.cv:
            self.jobs[jid] = {
                "id": jid, "kind": kind, "title": title, "song": song, "output": None,
                "state": "waiting", "phase": "", "progress": 0.0, "error": "", "details": "", "problem": "",
                "work": work, "folder": folder, "at": time.monotonic(),
            }
            self.order.append(jid)
            self.cv.notify()
        return jid

    def all(self):
        hidden = ("work", "folder", "at")
        with self.cv:
            return [{k: v for k, v in job.items() if k not in hidden}
                    for job in sorted(self.jobs.values(), key=lambda j: j["at"])]

    def converting(self, song):
        with self.cv:
            return any(j["kind"] == "convert" and j["song"] == song and j["state"] != "done"
                       for j in self.jobs.values())

    def busy(self, kind, song):
        """Is a job of this kind, or of any if it's None, waiting or running?"""
        with self.cv:
            return any(kind in (None, j["kind"]) and j["song"] == song and j["state"] in ("waiting", "running")
                       for j in self.jobs.values())

    def _get(self, jid):
        if jid not in self.jobs:
            raise Problem("That job isn't here any more.", "missing")
        return self.jobs[jid]

    def retry(self, jid):
        with self.cv:
            job = self._get(jid)
            if job["state"] != "failed":
                raise Problem("That one hasn't failed.")
            job.update(state="waiting", phase="", progress=0.0, error="", details="", problem="")
            self.order.append(jid)
            self.cv.notify()

    def dismiss(self, jid):
        """Stop it if it's running or waiting, and forget it."""
        with self.cv:
            job = self._get(jid)
            del self.jobs[jid]
            if jid in self.order:
                self.order.remove(jid)
            if self.running and self.running[0] == jid:
                self.running[1].cancel()     # the worker clears up after it
            else:
                self._clear(job)

    def stop(self):
        with self.cv:
            self.stopping = True
            self.order.clear()
            self.cv.notify()
            running = self.running
            for job in self.jobs.values():
                self._clear(job)
        if running:
            running[1].cancel(wait=5)
            with self.cv:                    # let it remove its own folder
                self.cv.wait_for(lambda: self.running is None, timeout=5)

    @staticmethod
    def _clear(job):
        if job["folder"]:
            shutil.rmtree(job["folder"], ignore_errors=True)

    def _work(self):
        while True:
            with self.cv:
                self.cv.wait_for(lambda: self.order or self.stopping)
                if self.stopping:
                    return
                job = self.jobs[self.order.pop(0)]
                job["state"] = "running"
                runner = Runner(self.cwd)
                self.running = (job["id"], runner)

            def progress(phase, part, job=job):
                job.update(phase=phase, progress=part)

            try:
                result = {"state": "done", **job["work"](runner, progress)}
            except Problem as exc:
                result = {"state": "failed", "error": str(exc), "problem": exc.kind, "details": tidy(runner.log)}
            except Exception as exc:  # noqa: BLE001 - shown on the page
                traceback.print_exc(file=sys.stderr)
                result = {"state": "failed", "error": "Something went wrong. Try again.",
                          "details": f"{tidy(runner.log)}\n{type(exc).__name__}: {exc}"}
            with self.cv:
                self.running = None
                job.update(result)
                if job["state"] == "done" or job["id"] not in self.jobs:
                    self._clear(job)
                self.cv.notify_all()
