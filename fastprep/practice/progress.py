"""Your own data: status, bookmarks, notes and the last code you ran.

Deliberately a separate database file. `python3 fastprep.py sync` rewrites rows
in fastprep.db, so anything of yours stored there would eventually be lost; and
that file is opened read-only everywhere else in this app.
"""

from __future__ import annotations

import functools
import inspect
import threading
import hashlib, json
import os
import sqlite3
import time

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT_PATH = os.path.join(HERE, "progress.db")

SCHEMA = """
CREATE TABLE IF NOT EXISTS progress (
    problem_id  TEXT PRIMARY KEY,
    status      TEXT,              -- attempted | solved | review | NULL
    bookmarked  INTEGER DEFAULT 0,
    notes       TEXT,
    updated_at  TEXT
);
CREATE TABLE IF NOT EXISTS submissions (
    problem_id  TEXT,
    language    TEXT,
    code        TEXT,
    passed      INTEGER,
    total       INTEGER,
    ran_at      TEXT,
    PRIMARY KEY (problem_id, language)
);
CREATE TABLE IF NOT EXISTS run_log (
    problem_id TEXT, language TEXT, passed INTEGER, total INTEGER, ran_at TEXT
);
CREATE TABLE IF NOT EXISTS custom_cases (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    problem_id  TEXT NOT NULL,
    inputs      TEXT,              -- json: [{name, type, rawValue}]
    expected    TEXT,              -- the expected output, as the bank writes it
    note        TEXT,
    created_at  TEXT
);
CREATE TABLE IF NOT EXISTS hidden_cases (
    problem_id  TEXT NOT NULL,     -- a published example or generated case you removed
    case_key    TEXT NOT NULL,     -- case_key(): a hash of its inputs and expected output
    created_at  TEXT,
    PRIMARY KEY (problem_id, case_key)
);
CREATE TABLE IF NOT EXISTS topic_progress (
    slug        TEXT PRIMARY KEY,
    status      TEXT,              -- reading | done | NULL
    notes       TEXT,
    checked     TEXT,              -- json: ids of revealed self-check questions
    scratch     TEXT,              -- code typed into the article's snippets
    updated_at  TEXT
);
CREATE TABLE IF NOT EXISTS reviews (
    problem_id  TEXT PRIMARY KEY,
    stage       INTEGER DEFAULT 0, -- how many spaced re-solves have passed
    due         TEXT,              -- when the next one is owed
    last        TEXT,              -- when the last one happened
    lapses      INTEGER DEFAULT 0  -- re-solves that failed
);
CREATE TABLE IF NOT EXISTS solves (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    problem_id  TEXT NOT NULL,
    language    TEXT,
    code        TEXT,              -- the code that solved it, as it was then
    via         TEXT,              -- submit | marked | review
    solved_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_solves ON solves(solved_at);
CREATE INDEX IF NOT EXISTS idx_status ON progress(status);
CREATE INDEX IF NOT EXISTS idx_cases  ON custom_cases(problem_id);
CREATE INDEX IF NOT EXISTS idx_due    ON reviews(due);
"""

# columns added after the first release; ALTER is idempotent via the catch
MIGRATIONS = (
    "ALTER TABLE progress ADD COLUMN plan TEXT",            # json: what you wrote before coding
    "ALTER TABLE progress ADD COLUMN postmortem TEXT",      # json: what you learned after
    "ALTER TABLE topic_progress ADD COLUMN extra TEXT",     # json: tried / recall / drill
)

STATUSES = ("attempted", "solved", "review")

# Spaced re-solves: a problem solved today is owed again in 3 days, then 10,
# then 30, then 90. Pass and it moves a stage out; fail and it comes back
# tomorrow. The intervals are the usual expanding-schedule ones; what matters
# is that nothing you solved is ever quietly forgotten.
REVIEW_DAYS = (3, 10, 30, 90)
MISTAKES = ("", "misread", "wrong-tool", "wrong-state", "off-by-one",
            "edge-case", "complexity", "bug", "none")


def _loads(raw, default):
    try:
        v = json.loads(raw) if raw else default
    except (TypeError, ValueError):
        return default
    return v if isinstance(v, type(default)) else default


def _one_at_a_time(cls):
    """Every request thread shares the one connection, and a method is often a
    read, a write and a commit: let each finish before the next begins, or two
    saves at once fail or undo each other."""
    def guard(fn):
        @functools.wraps(fn)
        def run(self, *args, **kwargs):
            with self._lock:
                return fn(self, *args, **kwargs)
        return run
    for name, fn in list(vars(cls).items()):
        if inspect.isfunction(fn) and name != "__init__":
            setattr(cls, name, guard(fn))
    return cls


@_one_at_a_time
class Progress:
    def __init__(self, path: str = DEFAULT_PATH):
        self.path = path
        self._lock = threading.RLock()                 # methods call each other
        self.conn = sqlite3.connect(path, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA journal_mode=WAL")
        self.conn.executescript(SCHEMA)
        for stmt in MIGRATIONS:
            try:
                self.conn.execute(stmt)
            except sqlite3.OperationalError:
                pass                                   # already there
        # problems solved before the history existed get an entry, dated when marked
        self.conn.execute(
            "INSERT INTO solves(problem_id, language, code, via, solved_at) "
            "SELECT p.problem_id, s.language, s.code, 'marked', p.updated_at FROM progress p "
            "LEFT JOIN submissions s ON s.problem_id = p.problem_id "
            "WHERE p.status='solved' AND NOT EXISTS (SELECT 1 FROM solves v WHERE v.problem_id=p.problem_id) "
            "GROUP BY p.problem_id")
        self.conn.commit()

    @staticmethod
    def _now() -> str:
        return time.strftime("%Y-%m-%dT%H:%M:%S")

    # ------------------------------------------------------------------ read
    def get(self, pid: str) -> dict:
        r = self.conn.execute("SELECT * FROM progress WHERE problem_id=?", (pid,)).fetchone()
        out = {"problemId": pid, "status": None, "bookmarked": False, "notes": "",
               "plan": {}, "postmortem": {}, "updatedAt": None, "submissions": {},
               "review": None}
        if r:
            out.update(status=r["status"], bookmarked=bool(r["bookmarked"]),
                       notes=r["notes"] or "", updatedAt=r["updated_at"],
                       plan=_loads(r["plan"], {}), postmortem=_loads(r["postmortem"], {}))
        out["review"] = self.review_get(pid)
        for s in self.conn.execute("SELECT * FROM submissions WHERE problem_id=?", (pid,)):
            out["submissions"][s["language"]] = {
                "code": s["code"], "passed": s["passed"], "total": s["total"],
                "ranAt": s["ran_at"]}
        return out

    def all(self) -> dict:
        out = {}
        for r in self.conn.execute("SELECT * FROM progress"):
            if r["status"] or r["bookmarked"] or (r["notes"] or "").strip():
                out[r["problem_id"]] = {"status": r["status"],
                                        "bookmarked": bool(r["bookmarked"]),
                                        "hasNotes": bool((r["notes"] or "").strip())}
        return out

    def ids_with(self, status: str | None = None, bookmarked: bool = False,
                 has_notes: bool = False) -> list[str]:
        sql, args = ["SELECT problem_id FROM progress WHERE 1=1"], []
        if status == "none":
            return []                      # handled by the caller (set difference)
        if status:
            sql.append("AND status=?"); args.append(status)
        if bookmarked:
            sql.append("AND bookmarked=1")
        if has_notes:
            sql.append("AND TRIM(COALESCE(notes,'')) <> ''")
        return [r[0] for r in self.conn.execute(" ".join(sql), args)]

    # -------------------------------------------------------- study space
    def topic_get(self, slug: str) -> dict:
        r = self.conn.execute("SELECT * FROM topic_progress WHERE slug=?",
                              (slug,)).fetchone()
        if not r:
            return {"slug": slug, "status": None, "notes": "", "checked": [],
                    "scratch": {}, "extra": {}, "updatedAt": None}
        return {"slug": slug, "status": r["status"], "notes": r["notes"] or "",
                "checked": json.loads(r["checked"] or "[]"),
                "scratch": json.loads(r["scratch"] or "{}"),
                "extra": _loads(r["extra"], {}),
                "updatedAt": r["updated_at"]}

    def topics_all(self) -> dict:
        out = {}
        for r in self.conn.execute("SELECT * FROM topic_progress"):
            if r["status"] or (r["notes"] or "").strip() or r["extra"] or r["checked"]:
                out[r["slug"]] = {"status": r["status"],
                                  "hasNotes": bool((r["notes"] or "").strip()),
                                  "checked": len(json.loads(r["checked"] or "[]")),
                                  "extra": _loads(r["extra"], {})}
        return out

    def topic_update(self, slug: str, **fields) -> dict:
        cur = self.topic_get(slug)
        sets, args = [], []
        for key, col in (("status", "status"), ("notes", "notes")):
            if key in fields:
                v = fields[key]
                if key == "status" and v not in (None, "", "reading", "done"):
                    raise ValueError("unknown study status: %r" % (v,))
                sets.append("%s=?" % col); args.append(v or None if key == "status" else (v or ""))
        for key, col in (("checked", "checked"), ("scratch", "scratch")):
            if key in fields:
                sets.append("%s=?" % col); args.append(json.dumps(fields[key]))
        if isinstance(fields.get("extra"), dict):
            # tried / recall / drill: merged, so one write never clears another
            extra = dict(cur["extra"])
            extra.update(fields["extra"])
            sets.append("extra=?"); args.append(json.dumps(extra))
        if not sets:
            return cur
        self.conn.execute(
            "INSERT INTO topic_progress(slug, updated_at) VALUES (?,?) "
            "ON CONFLICT(slug) DO NOTHING", (slug, self._now()))
        self.conn.execute("UPDATE topic_progress SET %s, updated_at=? WHERE slug=?"
                          % ", ".join(sets), args + [self._now(), slug])
        self.conn.commit()
        return self.topic_get(slug)

    def stats(self) -> dict:
        rows = dict(self.conn.execute(
            "SELECT COALESCE(status,'none'), COUNT(*) FROM progress GROUP BY 1").fetchall())
        rows["bookmarked"] = self.conn.execute(
            "SELECT COUNT(*) FROM progress WHERE bookmarked=1").fetchone()[0]
        rows["runs"] = self.conn.execute("SELECT COUNT(*) FROM run_log").fetchone()[0]
        rows["topicsRead"] = self.conn.execute(
            "SELECT COUNT(*) FROM topic_progress WHERE status='done'").fetchone()[0]
        return rows

    # ----------------------------------------------------------------- write
    def update(self, pid: str, **fields) -> dict:
        cur = self.get(pid)
        status = fields.get("status", cur["status"])
        if status in ("", "none"):
            status = None
        if status is not None and status not in STATUSES:
            raise ValueError("unknown status %r" % (status,))
        bookmarked = fields.get("bookmarked", cur["bookmarked"])
        notes = fields.get("notes", cur["notes"])
        plan = dict(cur["plan"])
        if isinstance(fields.get("plan"), dict):
            plan.update({k: str(v or "") for k, v in fields["plan"].items()
                         if k in ("approach", "invariant", "complexity", "edges")})
        pm = dict(cur["postmortem"])
        if isinstance(fields.get("postmortem"), dict):
            for k, v in fields["postmortem"].items():
                if k in ("insight", "missed", "mistake", "minutes"):
                    pm[k] = str(v or "")
            if pm.get("mistake") not in MISTAKES:
                raise ValueError("unknown mistake kind %r" % (pm.get("mistake"),))
        self.conn.execute(
            "INSERT INTO progress(problem_id, status, bookmarked, notes, plan, postmortem, "
            "updated_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(problem_id) DO UPDATE SET "
            "status=excluded.status, bookmarked=excluded.bookmarked, "
            "notes=excluded.notes, plan=excluded.plan, postmortem=excluded.postmortem, "
            "updated_at=excluded.updated_at",
            (pid, status, 1 if bookmarked else 0, notes, json.dumps(plan), json.dumps(pm),
             self._now()))
        if status == "solved" and cur["status"] != "solved":
            self._schedule(pid, 0)
            if not fields.get("_quiet_solve"):
                self._log_solve(pid, None, None, "marked")
        elif status != "solved" and cur["status"] == "solved":
            self.conn.execute("DELETE FROM reviews WHERE problem_id=?", (pid,))
        self.conn.commit()
        return self.get(pid)

    # ----------------------------------------------------------------- solves
    def _log_solve(self, pid: str, language: str | None, code: str | None, via: str) -> None:
        if code is None:
            # marked by hand: keep the code you ran last, whichever language it was
            r = self.conn.execute("SELECT language, code FROM submissions WHERE problem_id=? "
                                  "ORDER BY ran_at DESC LIMIT 1", (pid,)).fetchone()
            if r:
                language, code = r["language"], r["code"]
        self.conn.execute("INSERT INTO solves(problem_id, language, code, via, solved_at) "
                          "VALUES (?,?,?,?,?)", (pid, language, code, via, self._now()))

    def mark_solved(self, pid: str, language: str, code: str, via: str = "submit") -> dict:
        """An accepted Submit: log it with its code, mark the problem solved, and
        if a re-solve was owed, count it as passed."""
        cur = self.get(pid)
        due = cur["review"] and cur["review"]["isDue"]
        self._log_solve(pid, language, code, "review" if due else via)
        if cur["status"] != "solved":
            self.update(pid, status="solved", _quiet_solve=True)
        elif due:
            self.review_done(pid, True)
        self.conn.commit()
        return self.get(pid)

    def attempts(self, pid: str) -> dict:
        """Every earlier run, the accepted solves with their code, and the code
        last run in each language."""
        q = self.conn.execute
        return {
            "runs": [dict(r) for r in q(
                "SELECT language, passed, total, ran_at AS at FROM run_log WHERE problem_id=? "
                "ORDER BY ran_at DESC, rowid DESC LIMIT 200", (pid,))],
            "solves": [dict(r) for r in q(
                "SELECT id, language, via, solved_at AS at, code FROM solves WHERE problem_id=? "
                "ORDER BY solved_at DESC, id DESC LIMIT 60", (pid,))],
            "last": [dict(r) for r in q(
                "SELECT language, passed, total, ran_at AS at, code FROM submissions WHERE problem_id=? "
                "ORDER BY ran_at DESC", (pid,))]}

    def recent_solves(self, limit: int = 30) -> list:
        out = []
        for r in self.conn.execute("SELECT * FROM solves ORDER BY solved_at DESC, id DESC LIMIT ?",
                                   (limit,)):
            out.append({"id": r["problem_id"], "language": r["language"], "via": r["via"],
                        "solvedAt": r["solved_at"], "hasCode": bool(r["code"]), "solveId": r["id"]})
        return out

    def solve_code(self, solve_id: int) -> dict | None:
        r = self.conn.execute("SELECT * FROM solves WHERE id=?", (solve_id,)).fetchone()
        return dict(r) if r else None

    # ---------------------------------------------------------------- reviews
    def _schedule(self, pid: str, stage: int, lapse: bool = False) -> None:
        days = REVIEW_DAYS[min(stage, len(REVIEW_DAYS) - 1)] if not lapse else 1
        due = time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime(time.time() + days * 86400))
        self.conn.execute(
            "INSERT INTO reviews(problem_id, stage, due, last, lapses) VALUES (?,?,?,?,0) "
            "ON CONFLICT(problem_id) DO UPDATE SET stage=excluded.stage, due=excluded.due, "
            "last=excluded.last, lapses=reviews.lapses + ?",
            (pid, stage, due, self._now(), 1 if lapse else 0))

    def review_get(self, pid: str) -> dict | None:
        r = self.conn.execute("SELECT * FROM reviews WHERE problem_id=?", (pid,)).fetchone()
        if not r:
            return None
        return {"stage": r["stage"], "due": r["due"], "last": r["last"],
                "lapses": r["lapses"], "isDue": (r["due"] or "") <= self._now()}

    def reviews(self) -> dict:
        """What is owed now, and what is coming."""
        now = self._now()
        due, later = [], 0
        for r in self.conn.execute("SELECT * FROM reviews ORDER BY due"):
            if (r["due"] or "") <= now:
                due.append({"id": r["problem_id"], "stage": r["stage"], "due": r["due"],
                            "lapses": r["lapses"]})
            else:
                later += 1
        return {"due": due, "later": later}

    def review_done(self, pid: str, passed: bool) -> dict | None:
        cur = self.review_get(pid)
        if cur is None:
            return None
        if passed:
            self._schedule(pid, cur["stage"] + 1)
        else:
            self._schedule(pid, 0, lapse=True)
        self.conn.commit()
        return self.review_get(pid)

    def mistakes(self) -> dict:
        """problem id -> the mistake kind named in its post-mortem."""
        out = {}
        for r in self.conn.execute(
                "SELECT problem_id, postmortem FROM progress WHERE postmortem IS NOT NULL"):
            m = _loads(r["postmortem"], {}).get("mistake")
            if m:
                out[r["problem_id"]] = m
        return out

    def save_submission(self, pid: str, language: str, code: str,
                        passed: int | None = None, total: int | None = None) -> None:
        now = self._now()
        self.conn.execute(
            "INSERT INTO submissions(problem_id, language, code, passed, total, ran_at) "
            "VALUES (?,?,?,?,?,?) ON CONFLICT(problem_id, language) DO UPDATE SET "
            "code=excluded.code, passed=excluded.passed, total=excluded.total, "
            "ran_at=excluded.ran_at", (pid, language, code, passed, total, now))
        if passed is not None:
            self.conn.execute(
                "INSERT INTO run_log(problem_id, language, passed, total, ran_at) "
                "VALUES (?,?,?,?,?)", (pid, language, passed, total, now))
            # a clean sweep of the visible examples counts as attempted, never
            # as solved: there are no hidden tests in this data to prove more
            row = self.conn.execute("SELECT status FROM progress WHERE problem_id=?",
                                    (pid,)).fetchone()
            if not row or not row["status"]:
                self.conn.execute(
                    "INSERT INTO progress(problem_id, status, bookmarked, notes, updated_at) "
                    "VALUES (?,?,0,'',?) ON CONFLICT(problem_id) DO UPDATE SET "
                    "status=COALESCE(progress.status, excluded.status), "
                    "updated_at=excluded.updated_at", (pid, "attempted", now))
        self.conn.commit()

    # ----------------------------------------------------------- custom cases
    def cases(self, pid: str) -> list:
        out = []
        for r in self.conn.execute(
                "SELECT * FROM custom_cases WHERE problem_id=? ORDER BY id", (pid,)):
            out.append({"caseId": r["id"], "inputs": json.loads(r["inputs"] or "[]"),
                        "expectedRaw": r["expected"], "note": r["note"] or "",
                        "createdAt": r["created_at"], "custom": True})
        return out

    def add_case(self, pid: str, inputs: list, expected: str, note: str = "") -> dict:
        cur = self.conn.execute(
            "INSERT INTO custom_cases(problem_id, inputs, expected, note, created_at) "
            "VALUES (?,?,?,?,?)",
            (pid, json.dumps(inputs), expected, note, self._now()))
        self.conn.commit()
        return {"caseId": cur.lastrowid}

    def update_case(self, case_id: int, inputs=None, expected=None, note=None) -> None:
        row = self.conn.execute("SELECT * FROM custom_cases WHERE id=?", (case_id,)).fetchone()
        if not row:
            raise ValueError("no custom case %r" % case_id)
        self.conn.execute(
            "UPDATE custom_cases SET inputs=?, expected=?, note=? WHERE id=?",
            (json.dumps(inputs) if inputs is not None else row["inputs"],
             row["expected"] if expected is None else expected,
             row["note"] if note is None else note, case_id))
        self.conn.commit()

    def delete_case(self, case_id: int) -> None:
        self.conn.execute("DELETE FROM custom_cases WHERE id=?", (case_id,))
        self.conn.commit()

    def add_cases(self, pid: str, cases: list) -> int:
        """Several custom cases in one transaction: all of them or none."""
        now = self._now()
        with self.conn:
            self.conn.executemany(
                "INSERT INTO custom_cases(problem_id, inputs, expected, note, created_at) "
                "VALUES (?,?,?,?,?)",
                [(pid, json.dumps(c["inputs"]), c.get("expected") or "", c.get("note") or "", now)
                 for c in cases])
        return len(cases)

    def delete_all_cases(self, pid: str) -> None:
        with self.conn:
            self.conn.execute("DELETE FROM custom_cases WHERE problem_id=?", (pid,))

    # ------------------------------------- removed examples / generated cases
    # Published examples and generated cases belong to the bank, so "remove"
    # hides them for you instead: keyed by content, a case that changes
    # upstream comes back, and restoring is always possible.
    @staticmethod
    def case_key(case: dict) -> str:
        blob = json.dumps([[i.get("name"), (i.get("rawValue") or "").strip()]
                           for i in case.get("inputs") or []] +
                          [(case.get("expectedRaw") or "").strip()])
        return hashlib.sha1(blob.encode("utf-8")).hexdigest()[:12]

    def hidden_keys(self, pid: str) -> set:
        return {r[0] for r in self.conn.execute(
            "SELECT case_key FROM hidden_cases WHERE problem_id=?", (pid,))}

    def hide_cases(self, pid: str, keys: list) -> None:
        now = self._now()
        with self.conn:
            self.conn.executemany(
                "INSERT OR IGNORE INTO hidden_cases(problem_id, case_key, created_at) VALUES (?,?,?)",
                [(pid, k, now) for k in keys])

    def unhide_cases(self, pid: str, keys=None) -> None:
        with self.conn:
            if keys is None:
                self.conn.execute("DELETE FROM hidden_cases WHERE problem_id=?", (pid,))
            else:
                self.conn.executemany("DELETE FROM hidden_cases WHERE problem_id=? AND case_key=?",
                                      [(pid, k) for k in keys])

    def export(self) -> dict:
        return {
            "version": 2,
            "reviews": [dict(r) for r in self.conn.execute("SELECT * FROM reviews")],
            "exportedAt": self._now(),
            "progress": [dict(r) for r in self.conn.execute("SELECT * FROM progress")],
            "submissions": [dict(r) for r in self.conn.execute("SELECT * FROM submissions")],
            "customCases": [dict(r) for r in self.conn.execute("SELECT * FROM custom_cases")],
            "hiddenCases": [dict(r) for r in self.conn.execute("SELECT * FROM hidden_cases")],
            "topics": [dict(r) for r in self.conn.execute("SELECT * FROM topic_progress")],
            "solves": [dict(r) for r in self.conn.execute("SELECT * FROM solves")],
        }
