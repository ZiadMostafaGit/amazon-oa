"""Keep your progress in a folder that outlives this machine.

Azure Container Apps (and anything else that sleeps) starts from a clean disk
every time it wakes. With FP_KEEP_DIR set to a mounted folder, this module

  * on start, copies progress.db back from it. If the folder cannot be read the
    app stops instead of starting empty: an empty start would later be saved
    over the real thing;
  * while running, looks every FP_KEEP_EVERY seconds (default 10) whether
    anything was written, and if so puts a fresh copy there;
  * keeps one copy per day besides, the newest 14;
  * does the same for the problem bank and its topic index after a sync, so new
    problems are not fetched again on every wake;
  * saves once more when asked to stop.

SQLite itself never opens a file in that folder: its locks do not work on a
network share. It works on the local disk; the folder only gets finished
copies, each put in place in one step.

Without FP_KEEP_DIR this does nothing at all.
"""

from __future__ import annotations

import glob
import hashlib
import json
import os
import shutil
import signal
import sqlite3
import threading
import time

DIR = os.environ.get("FP_KEEP_DIR", "")
EVERY = float(os.environ.get("FP_KEEP_EVERY", "10"))
DAYS = 14
BANK_EVERY = 60


def enabled() -> bool:
    return bool(DIR)


def _good(path: str) -> bool:
    try:
        c = sqlite3.connect("file:%s?mode=ro&immutable=1" % path, uri=True)
        try:
            return c.execute("PRAGMA quick_check").fetchone()[0] == "ok"
        finally:
            c.close()
    except sqlite3.Error:
        return False


def _digest(path: str) -> str:
    h = hashlib.sha1()
    with open(path, "rb") as f:
        for block in iter(lambda: f.read(1 << 20), b""):
            h.update(block)
    return h.hexdigest()


def _put(src: str, dst: str) -> None:
    """src -> dst in the kept folder; a reader sees the old file or the new."""
    tmp = dst + ".part"
    with open(src, "rb") as a, open(tmp, "wb") as b:
        shutil.copyfileobj(a, b, 1 << 20)
        b.flush()
        os.fsync(b.fileno())
    os.replace(tmp, dst)


def _fetch(src: str, dst: str) -> None:
    os.makedirs(os.path.dirname(os.path.abspath(dst)), exist_ok=True)
    tmp = dst + ".part"
    shutil.copyfile(src, tmp)
    if not _good(tmp):
        os.remove(tmp)
        raise ValueError("%s is damaged" % src)
    os.replace(tmp, dst)


def restore(progress_path: str) -> str:
    """Bring progress.db back. Raises rather than start empty by mistake."""
    if os.path.exists(progress_path) and os.path.getsize(progress_path) > 0:
        return "kept the local progress.db"
    names = os.listdir(DIR)                     # raises when the folder is not there
    days = sorted((n for n in names if n.startswith("progress-") and n.endswith(".db")), reverse=True)
    found = (["progress.db"] if "progress.db" in names else []) + days
    for n in found:
        try:
            _fetch(os.path.join(DIR, n), progress_path)
            return "restored from " + n
        except ValueError as e:
            print("  keep      " + str(e))
    if found:
        raise RuntimeError("no saved progress in %s could be read" % DIR)
    return "nothing saved yet"


def restore_bank(bank_path: str, index_path: str) -> str:
    """The bank as last synced, if it grew from the one in this image. A new
    image starts from its own (it may hold repairs) and syncs from there."""
    global _BASE
    _BASE = _digest(bank_path)
    try:
        with open(os.path.join(DIR, "bank.json")) as f:
            if json.load(f).get("base") != _BASE:
                return "this image's own"
        _fetch(os.path.join(DIR, "bank.db"), bank_path)
        saved = os.path.join(DIR, "bank-topics.json")
        if os.path.exists(saved):
            shutil.copyfile(saved, index_path + ".part")
            os.replace(index_path + ".part", index_path)
        return "as last synced"
    except (OSError, ValueError):
        return "this image's own"


_BASE = ""


class Keeper:
    def __init__(self, progress_path: str, bank_path: str | None = None,
                 index_path: str | None = None, busy=lambda: False):
        self.path, self.bank, self.index, self.busy = progress_path, bank_path, index_path, busy
        self.lock = threading.Lock()
        self.status = "waiting"
        self.seen = self._version("conn", progress_path)
        self.bank_seen = self._version("bank_conn", bank_path) if bank_path else None
        self.bank_at = time.time()
        self.day_at = 0.0

    def _version(self, attr: str, path: str):
        """Changes whenever another connection commits; costs nothing to ask."""
        c = getattr(self, attr, None)
        if c is None:
            c = sqlite3.connect("file:%s?mode=ro" % path, uri=True, check_same_thread=False)
            setattr(self, attr, c)
        return c.execute("PRAGMA data_version").fetchone()[0]

    def _copy(self, conn, name: str) -> str:
        local = self.path + "." + name + ".copy"
        if os.path.exists(local):
            os.remove(local)
        out = sqlite3.connect(local)
        conn.backup(out)
        out.execute("PRAGMA journal_mode=DELETE")    # one file, no -wal beside it
        out.close()
        return local

    def save(self, force: bool = False) -> str:
        with self.lock:
            v = self._version("conn", self.path)
            if v == self.seen and not force:
                return "unchanged"
            local = self._copy(self.conn, "progress")
            try:
                _put(local, os.path.join(DIR, "progress.db"))
                self.seen = v
                self.status = "saved " + time.strftime("%F %T")
                day = os.path.join(DIR, "progress-%s.db" % time.strftime("%F"))
                if time.time() - self.day_at > 600 or not os.path.exists(day):
                    _put(local, day)
                    self.day_at = time.time()
                for old in sorted(glob.glob(os.path.join(glob.escape(DIR), "progress-*.db")))[:-DAYS]:
                    os.remove(old)
            finally:
                os.remove(local)
            return self.status

    def save_bank(self) -> str:
        with self.lock:
            v = self._version("bank_conn", self.bank)
            if v == self.bank_seen or self.busy():
                return "unchanged"
            local = self._copy(self.bank_conn, "bank")
            try:
                # the note goes first and last: a half-made pair is never used
                note = os.path.join(DIR, "bank.json")
                if os.path.exists(note):
                    os.remove(note)
                _put(local, os.path.join(DIR, "bank.db"))
                if self.index and os.path.exists(self.index):
                    _put(self.index, os.path.join(DIR, "bank-topics.json"))
                with open(local, "w") as f:
                    json.dump({"base": _BASE, "saved": time.strftime("%F %T")}, f)
                _put(local, note)
                self.bank_seen = v
            finally:
                os.remove(local)
            return "saved"

    def _tick(self) -> None:
        try:
            self.save()
            if self.bank and time.time() - self.bank_at > BANK_EVERY:
                self.bank_at = time.time()
                self.save_bank()
        except Exception as e:                       # tried again on the next round
            self.status = "NOT SAVED: %s" % e
            print("keep: " + self.status, flush=True)

    def start(self) -> "Keeper":
        def loop():
            while True:
                time.sleep(EVERY)
                self._tick()
        threading.Thread(target=loop, daemon=True, name="keep").start()

        def on_stop(signum, frame):
            # in its own thread: the main one may hold a lock save() needs
            t = threading.Thread(target=self._tick)
            t.start()
            t.join(20)
            os._exit(0)
        for sig in (signal.SIGTERM, signal.SIGINT):
            try:
                signal.signal(sig, on_stop)
            except ValueError:
                pass                                 # not the main thread (tests)
        return self
