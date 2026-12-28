"""Runs the outside programs (ffmpeg, yt-dlp, Demucs) for one job."""

import os
import signal
import subprocess
import threading

from .problems import Problem

PATH = "/opt/homebrew/bin:/usr/local/bin:"


class Runner:
    def __init__(self, cwd, echo=False):
        self.cwd = cwd
        self.echo = echo
        self.log = ""
        self.cancelled = False
        self.proc = None
        self.lock = threading.Lock()

    def run(self, cmd, on_line=None):
        """Run it to the end, passing on each line it prints. Returns its exit code."""
        env = dict(os.environ, PYTHONUNBUFFERED="1", PATH=PATH + os.environ.get("PATH", ""))
        with self.lock:
            if self.cancelled:
                raise Problem("Cancelled.")
            # Its own process group, so cancelling also stops what it started.
            self.proc = subprocess.Popen(
                cmd, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                stderr=subprocess.STDOUT, text=True, encoding="utf-8",
                errors="replace", env=env, cwd=self.cwd, start_new_session=True)
        try:
            with self.proc.stdout as lines:
                for line in lines:
                    self.log = (self.log + line)[-6000:]
                    if self.echo:
                        print(line, end="", flush=True)
                    if on_line:
                        on_line(line)
            code = self.proc.wait()
        except BaseException:
            self.cancel()
            raise
        if self.cancelled:
            raise Problem("Cancelled.")
        return code

    def cancel(self, wait=0):
        with self.lock:
            self.cancelled = True
            proc = self.proc
        if not proc or proc.poll() is not None:
            return
        try:
            os.killpg(proc.pid, signal.SIGTERM)
            if wait:
                try:
                    proc.wait(wait)
                except subprocess.TimeoutExpired:
                    os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
