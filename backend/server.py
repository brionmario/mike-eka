"""
The converter's server, which the studio page talks to. It only listens on this
computer, and `npm start` in frontend/ starts and stops it.

    python -m backend.server [--port 8777]
"""

import argparse
import errno
import signal
import sys
import threading
from http.server import ThreadingHTTPServer

from .api.http import Handler
from .api.routes import ROUTES, Studio
from .services.project import Project


class Server(ThreadingHTTPServer):
    daemon_threads = True
    routes = ROUTES

    def __init__(self, port, studio):
        super().__init__(("127.0.0.1", port), Handler)
        self.studio = studio


def bind(port, tries, studio):
    for candidate in range(port, port + tries):
        try:
            return Server(candidate, studio)
        except OSError as exc:
            if exc.errno not in (errno.EADDRINUSE, errno.EACCES):
                raise
    return sys.exit(f"Ports {port} to {port + tries - 1} are all in use. Pick another with --port.")


def main():
    ap = argparse.ArgumentParser(prog="backend.server")
    ap.add_argument("--port", type=int, default=8777)
    # The next two are for frontend/converter.mjs, which starts this.
    ap.add_argument("--dashboard", default="", help=argparse.SUPPRESS)
    ap.add_argument("--child", action="store_true", help=argparse.SUPPRESS)
    args = ap.parse_args()

    project = Project()
    project.clear_old_work()
    studio = Studio(project, args.dashboard)
    srv = bind(args.port, 20, studio)

    def stop(*_):
        # shutdown() waits for the loop below, so it can't run on this thread.
        threading.Thread(target=srv.shutdown, daemon=True).start()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    if args.child:
        # The frontend holds the other end of stdin. When it goes, so do we.
        def watch():
            sys.stdin.buffer.read()
            srv.shutdown()
        threading.Thread(target=watch, daemon=True).start()

    url = f"http://127.0.0.1:{srv.server_address[1]}/"
    print(f"Studio: {url}", flush=True)
    if not args.child:
        print("Ctrl+C to stop.", flush=True)
    try:
        srv.serve_forever()
    finally:
        studio.jobs.stop()


if __name__ == "__main__":
    main()
