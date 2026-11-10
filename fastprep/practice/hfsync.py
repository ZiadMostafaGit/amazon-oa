"""Keep progress.db alive on a host whose disk does not survive a restart.

Free hosts like Hugging Face Spaces wipe their filesystem whenever the app
restarts or wakes from sleep. With FP_BACKUP_REPO and FP_BACKUP_TOKEN set,
this module

  * on start, restores progress.db from the private backup repo (branch
    `live` if this host has pushed before, else the server's nightly `main`),
  * every FP_BACKUP_EVERY seconds (default 600), if anything changed, pushes a
    fresh copy to the `live` branch (one orphan commit: the branch never grows),
  * and pushes once more when the process is asked to stop.

Without those variables (the VPS, a laptop) it does nothing at all.

    FP_BACKUP_REPO   owner/name, e.g. ZiadMostafaGit/amazon-oa-backups
    FP_BACKUP_TOKEN  a GitHub fine-grained token: that repo only, Contents read+write
"""

from __future__ import annotations

import json
import os
import shutil
import signal
import sqlite3
import subprocess
import tempfile
import threading
import time

REPO = os.environ.get("FP_BACKUP_REPO", "")
TOKEN = os.environ.get("FP_BACKUP_TOKEN", "")
EVERY = int(os.environ.get("FP_BACKUP_EVERY", "600"))
BRANCH = "live"


def enabled() -> bool:
    return bool(REPO and TOKEN and shutil.which("git"))


def _remote() -> str:
    return "https://x-access-token:%s@github.com/%s.git" % (TOKEN, REPO)


def _git(args, cwd=None, timeout=120):
    env = {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "HOME": tempfile.gettempdir(),
           "GIT_TERMINAL_PROMPT": "0"}
    r = subprocess.run(["git"] + args, cwd=cwd, capture_output=True, text=True,
                       timeout=timeout, env=env)
    # never let the token reach a log line
    return r.returncode, (r.stdout + r.stderr).replace(TOKEN, "***")


def restore(progress_path: str) -> str:
    """Fill progress_path from the backup if it is missing. Returns what happened."""
    if not enabled():
        return "off"
    if os.path.exists(progress_path) and os.path.getsize(progress_path) > 0:
        return "kept the local progress.db"
    work = tempfile.mkdtemp(prefix="fprestore")
    try:
        for branch in (BRANCH, "main"):
            rc, _ = _git(["clone", "-q", "--depth", "1", "--branch", branch, _remote(), work + "/r"])
            if rc == 0:
                src = os.path.join(work, "r", "data", "progress.bak.db")
                if os.path.exists(src):
                    os.makedirs(os.path.dirname(os.path.abspath(progress_path)), exist_ok=True)
                    shutil.copy(src, progress_path)
                    return "restored from %s" % branch
            shutil.rmtree(work + "/r", ignore_errors=True)
        return "nothing to restore yet"
    finally:
        shutil.rmtree(work, ignore_errors=True)


class Pusher:
    def __init__(self, progress_path: str):
        self.path = progress_path
        self.last = None
        self.lock = threading.Lock()
        self.status = "waiting"

    def _fingerprint(self):
        try:
            c = sqlite3.connect("file:%s?mode=ro" % self.path, uri=True)
            rows = []
            for (t,) in c.execute("select name from sqlite_master where type='table' order by name"):
                rows.append((t, c.execute('select count(*), total(length(quote(%s.rowid))) from "%s"'
                                          % (t, t)).fetchone()))
            # cheap but sensitive: counts plus the newest timestamps
            for t, col in (("progress", "updated_at"), ("submissions", "ran_at"),
                           ("solves", "solved_at"), ("run_log", "ran_at")):
                try:
                    rows.append((t, c.execute('select max(%s) from "%s"' % (col, t)).fetchone()))
                except sqlite3.Error:
                    pass
            c.close()
            return json.dumps(rows, default=str)
        except sqlite3.Error:
            return None

    def push(self, force: bool = False) -> str:
        with self.lock:
            fp = self._fingerprint()
            if fp is None or (fp == self.last and not force):
                return "unchanged"
            work = tempfile.mkdtemp(prefix="fppush")
            try:
                os.makedirs(work + "/data")
                a = sqlite3.connect(self.path); b = sqlite3.connect(work + "/data/progress.bak.db")
                a.backup(b); b.close()
                out = {}
                for (t,) in a.execute("select name from sqlite_master where type='table'"):
                    cur = a.execute('select * from "%s"' % t)
                    cols = [d[0] for d in cur.description]
                    out[t] = [dict(zip(cols, r)) for r in cur]
                a.close()
                with open(work + "/data/progress.json", "w") as f:
                    json.dump(out, f, indent=1, default=str)
                with open(work + "/README.md", "w") as f:
                    f.write("Live progress from the free host, %s.\n" % time.strftime("%F %T UTC", time.gmtime()))
                for args in (["init", "-q", "-b", BRANCH], ["add", "-A"],
                             ["-c", "user.name=fastprep", "-c", "user.email=backup@localhost",
                              "commit", "-qm", "progress " + time.strftime("%F %T")],
                             ["push", "-q", "-f", _remote(), BRANCH]):
                    rc, msg = _git(args, cwd=work)
                    if rc != 0:
                        self.status = "push failed: " + msg.strip()[-300:]
                        return self.status
                self.last = fp
                self.status = "pushed " + time.strftime("%F %T")
                return self.status
            finally:
                shutil.rmtree(work, ignore_errors=True)

    def start(self):
        self.last = self._fingerprint()          # what we just restored needs no push

        def loop():
            while True:
                time.sleep(EVERY)
                try:
                    self.push()
                except Exception as e:           # never take the site down over a backup
                    self.status = "error: %s" % e

        threading.Thread(target=loop, daemon=True, name="hfsync").start()

        def on_stop(signum, frame):
            try:
                self.push()
            finally:
                raise SystemExit(0)
        for sig in (signal.SIGTERM, signal.SIGINT):
            try:
                signal.signal(sig, on_stop)
            except ValueError:
                pass                              # not the main thread (tests)
        return self
