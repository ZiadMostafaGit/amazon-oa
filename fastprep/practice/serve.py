#!/usr/bin/env python3
"""FastPrep practice - a local web app over the offline problem bank.

    python3 serve.py                 # http://127.0.0.1:8900
    python3 serve.py --port 9000 --open
    python3 serve.py --prefetch-images   # warm the image cache, then exit
    python3 serve.py --selftest          # run the test suite and exit

The request handlers never write to fastprep.db: it is opened read-only, and
your progress lives in progress.db next to this file. The one writer is the
background sync (banksync.py), which pulls newly published problems into the
bank every few hours on its own connection; --offline or --no-sync turn it off.
"""

from __future__ import annotations

import argparse
import json
import mimetypes
import os
import re
import sys
import threading
import time
import traceback
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

import banksync
import compiled
import fixes as fixes_mod
import fpdb
import images
import auth
import hfsync
import bigcases
import today as today_mod
import languages
import rustide
import lsp
import idespecs  # noqa: F401  (registers the Go, Java and Python servers)
import pycheck
import progress as progress_mod
import runner
import solutions as solutions_mod
import learn as learn_mod
import topics as topics_mod
import match as match_mod
import path as path_mod
import roadmap_view as roadmap_mod
sys.path.insert(0, os.path.join(HERE, "tools"))
from gaps import gaps_for

STATIC = os.path.join(HERE, "static")


def _static_version() -> str:
    """A fingerprint of every front-end file. It goes on each script/style URL
    (so a browser can never mix an old file into a new page) and into
    /api/health (so an open tab notices a deploy and reloads itself)."""
    import hashlib
    h = hashlib.sha1()
    for root, dirs, files in os.walk(STATIC):
        dirs.sort()
        for name in sorted(files):
            if name.endswith((".js", ".css", ".html")):
                with open(os.path.join(root, name), "rb") as f:
                    h.update(name.encode()); h.update(f.read())
    return h.hexdigest()[:10]


VERSION = _static_version()


def _logos() -> dict:
    """Company name -> file in static/logos. A page without logos still works,
    so a missing or broken manifest just means initials instead."""
    try:
        with open(os.path.join(STATIC, "logos", "manifest.json"), encoding="utf-8") as f:
            return json.load(f).get("byName") or {}
    except (OSError, ValueError):
        return {}


mimetypes.add_type("application/javascript", ".js")

BANK: fpdb.Bank
PROGRESS: progress_mod.Progress
MATCHER: match_mod.Matcher
SYNC = banksync.DisabledSync("not started")
ALLOW_FETCH = True
PUSHER = None           # hfsync.Pusher on hosts that lose their disk
BASE_PATH = ""          # e.g. "/site" when a reverse proxy mounts the app there


# --------------------------------------------------------------------------
# request helpers
# --------------------------------------------------------------------------
def _filters_from_query(q: dict) -> tuple[dict, str, int, int, str]:
    """Query string -> filter dict. Repeated keys mean OR inside a facet;
    different keys mean AND across facets."""
    multi = lambda k: [v for v in q.get(k, []) if v != ""]
    f = {
        "company": multi("company"), "difficulty": multi("difficulty"),
        "platform": multi("platform"), "format": multi("format"),
        "stage": multi("stage"), "topic": multi("topic"),
        "employment": multi("employment"), "role": multi("role"),
        "q": (q.get("q") or [""])[0],
        "seenFrom": (q.get("seenFrom") or [""])[0],
        "seenTo": (q.get("seenTo") or [""])[0],
        "seenOnFrom": (q.get("seenOnFrom") or [""])[0],
        "seenOnTo": (q.get("seenOnTo") or [""])[0],
        "minSeen": (q.get("minSeen") or [""])[0],
        "maxSeen": (q.get("maxSeen") or [""])[0],
        "hasImages": (q.get("hasImages") or [""])[0] in ("1", "true", "yes"),
    }
    # progress facets live in the other database: resolve them to an id scope
    status = (q.get("status") or [""])[0]
    bookmarked = (q.get("bookmarked") or [""])[0] in ("1", "true", "yes")
    has_notes = (q.get("hasNotes") or [""])[0] in ("1", "true", "yes")
    has_solution = (q.get("hasSolution") or [""])[0] in ("1", "true", "yes")
    if status or bookmarked or has_notes:
        if status == "none":
            touched = set(PROGRESS.ids_with(bookmarked=bookmarked, has_notes=has_notes))
            known = {r[0] for r in BANK.conn.execute(
                "SELECT id FROM problems")}
            with_status = {r["problem_id"] for r in PROGRESS.conn.execute(
                "SELECT problem_id FROM progress WHERE status IS NOT NULL")}
            f["ids"] = sorted(known - with_status)
        else:
            f["ids"] = PROGRESS.ids_with(status=status or None, bookmarked=bookmarked,
                                         has_notes=has_notes)
    if has_solution:
        # another id scope, intersected with whatever the progress facets left
        verified = solutions_mod.verified_ids()
        f["ids"] = sorted(set(f["ids"]) & verified) if f.get("ids") is not None else sorted(verified)
    sort = (q.get("sort") or ["priority"])[0]
    direction = (q.get("dir") or [""])[0]
    limit = max(1, min(int((q.get("limit") or ["50"])[0] or 50), 500))
    offset = max(0, int((q.get("offset") or ["0"])[0] or 0))
    return f, sort, limit, offset, direction


def _mark_hidden(pid: str, *lists) -> None:
    """Give every bank case its key, and say which ones you removed."""
    hidden = PROGRESS.hidden_keys(pid)
    for cases in lists:
        for c in cases:
            c["key"] = PROGRESS.case_key(c)
            c["hidden"] = c["key"] in hidden


def _visible(pid: str, cases: list) -> list:
    hidden = PROGRESS.hidden_keys(pid)
    return [c for c in cases if PROGRESS.case_key(c) not in hidden] if hidden else cases


def _clean_case(body: dict, params: list) -> dict:
    """One custom case from the client, checked against the problem's inputs.

    Every bank value is JSON (arrays, numbers, quoted strings, null in trees),
    so a value that doesn't parse would only fail later, inside the runner,
    with a far worse message.
    """
    inputs = body.get("inputs")
    if not isinstance(inputs, list):
        raise ValueError("inputs must be a list")
    by_name = {i.get("name"): i for i in inputs if isinstance(i, dict)}
    out = []
    for p in params:
        i = by_name.get(p["name"])
        if i is None:
            raise ValueError("missing input %r" % p["name"])
        raw = i.get("rawValue")
        raw = raw if isinstance(raw, str) else json.dumps(raw)
        try:
            json.loads(raw)
        except ValueError:
            raise ValueError("%s: %s is not valid JSON" % (p["name"], raw[:80]))
        out.append({"name": p["name"], "type": p["type"], "rawValue": raw})
    extra = set(by_name) - {p["name"] for p in params}
    if extra:
        raise ValueError("unknown input %s (this problem takes %s)" % (
            ", ".join(sorted(map(str, extra))), ", ".join(p["name"] for p in params)))
    exp = body.get("expected")
    exp = "" if exp is None else exp if isinstance(exp, str) else json.dumps(exp)
    return {"inputs": out, "expected": exp.strip(), "note": str(body.get("note") or "").strip()[:300]}


def _problem_payload(detail: dict) -> dict:
    """Everything the problem view needs, in one place.

    Both the JSON endpoint and the inlined first paint go through here - when
    they were built separately, the inlined copy silently lost the stored
    solution and the user's own test cases.
    """
    pid = detail["id"]
    detail["languages"] = languages.catalogue(detail)
    detail["cases"] = BANK.runnable_cases(detail)
    detail["customCases"] = PROGRESS.cases(pid)
    detail["generatedCases"] = solutions_mod.generated_cases(pid)
    _mark_hidden(pid, detail["cases"], detail["generatedCases"])
    detail["progress"] = PROGRESS.get(pid)
    detail["solution"] = solutions_mod.get(pid, detail.get("practiceFormat") or "algorithm",
                                           detail.get("functionName"))
    if detail["solution"] is not None:
        detail["solution"]["cpp"] = solutions_mod.get_cpp(pid)
    # the canon topics this problem practises: the tags under the statement
    # link straight into the study space
    detail["studyTopics"] = topics_mod.topics_for(pid)
    # say what this problem does not have, rather than rendering empty sections
    detail["gaps"] = gaps_for(detail)
    # a hand-written repair laid over the source (clearer statement, hints, the
    # pattern it is an instance of), and where the KHATT plan schedules it
    detail["fix"] = fixes_mod.get(pid)
    detail["khatt"] = fixes_mod.khatt_for(pid)
    # where it sits in the DSA path, so the problem can offer "next in path"
    detail["path"] = (roadmap_mod.position(pid, BANK) if roadmap_mod.available() else None) or path_mod.position(pid, BANK)
    return detail


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "FastPrepPractice/1.0"

    # ------------------------------------------------------------- plumbing
    def log_message(self, fmt, *args):
        if os.environ.get("FP_VERBOSE"):
            super().log_message(fmt, *args)

    def _send(self, code: int, body: bytes, ctype: str, extra: dict | None = None):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _json(self, obj, code: int = 200, extra: dict | None = None):
        self._send(code, json.dumps(obj).encode("utf-8"), "application/json", extra)

    def _error(self, code: int, message: str):
        self._json({"error": message}, code)

    def _body(self) -> dict:
        n = int(self.headers.get("Content-Length") or 0)
        if n <= 0:
            return {}
        if n > 4_000_000:
            raise ValueError("request body too large")
        return json.loads(self.rfile.read(n) or b"{}")

    # ------------------------------------------------------------------ GET
    # Everything this app answers at its own root. Anything else in the first
    # segment can only be a mount prefix a proxy added.
    ROUTES = {"api", "login", "index.html", "favicon.ico", "vendor", "logos",
              "styles.css", "shell.css", "motion.css", "motion.js", "app.js", "views.js", "browse.js",
              "today.js", "extras.js", "shell.js", "skin.css", "city.css", "city.js", "wall.js", "wall.css", "learn.js", "learn.css", "paint.js", "solve-machines.css", "cityscape.js", "citykit.js", "solve.css", "pages.css",
              "machines.js", "replay.js", "power.js", "testcells.js", "attempts.js", "bench.js", "path.js", "study.js", "finder.js", "timer.js", "share.js",
              "editor.js", "editkit.js", "casesio.js", "pyenv.js", "ide.js",
              "cppcomplete.js", "javacomplete.js", "rustcomplete.js",
              "gocomplete.js", "go-std.json"}

    @staticmethod
    def _prefix(original: str, stripped: str) -> str:
        """The mount point a proxy forwarded, e.g. "/site", or ""."""
        if stripped != "/" and original.endswith(stripped):
            return original[: len(original) - len(stripped)].rstrip("/")
        if stripped == "/":
            return original.rstrip("/")
        return ""

    def _strip_base(self, path: str) -> str:
        """Remove a mount prefix that a reverse proxy forwards verbatim.

        nginx `proxy_pass http://app;` (no trailing slash) passes /site/api/x
        through unchanged; with a trailing slash it strips the prefix. Both
        have to work, and a deployment should not break because an env var was
        forgotten - so an explicit --base-path wins, and otherwise any first
        segment that is not one of this app's own routes is treated as a mount
        prefix when what follows IS one.
        """
        if BASE_PATH and (path == BASE_PATH or path.startswith(BASE_PATH + "/")):
            return path[len(BASE_PATH):] or "/"
        # a proxy that announces its mount point is believed before guessing
        announced = (self.headers.get("X-Forwarded-Prefix") or "").rstrip("/")
        if announced and (path == announced or path.startswith(announced + "/")):
            return path[len(announced):] or "/"
        segments = path.lstrip("/").split("/")
        for i, seg in enumerate(segments):
            if seg in self.ROUTES:
                return "/" + "/".join(segments[i:]) if i else path
        # nothing recognisable, but a directory-style path can only be the
        # mount root: /site/ , /a/b/ , ...
        if path.endswith("/"):
            return "/"
        return path

    def do_GET(self):
        url = urlparse(self.path)
        # /site -> /site/ , so the page's relative URLs resolve inside the
        # mount point instead of one level above it. Only for a SINGLE unknown
        # segment: /site/nope is a typo and must stay a 404, not silently
        # redirect into the app.
        seg = url.path.strip("/")
        single = seg != "" and "/" not in seg
        # ...but never for something that exists, or that looks like a file:
        # /_selftest.html is a page, not a mount point.
        looks_like_a_file = "." in seg or os.path.isfile(os.path.join(STATIC, seg))
        if single and not url.path.endswith("/") and not looks_like_a_file \
                and seg not in self.ROUTES:
            target = url.path + "/" + (("?" + url.query) if url.query else "")
            self.send_response(301)
            self.send_header("Location", target)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        path, q = self._strip_base(url.path), parse_qs(url.query)
        prefix = self._prefix(url.path, path)
        if path == "/login":
            nxt = (q.get("next") or [prefix + "/"])[0]
            return self._send(200, auth.page(prefix, nxt), "text/html; charset=utf-8")
        if not auth.allowed(path) and not auth.signed_in(self.headers):
            return auth.deny(self, path, prefix, self.path)
        try:
            if path.startswith("/api/"):
                return self._api_get(path, q)
            return self._static(path)
        except Exception:
            traceback.print_exc()
            return self._error(500, "internal error")

    do_HEAD = do_GET

    def _api_get(self, path: str, q: dict):
        if path == "/api/health":
            return self._json({
                "ok": True, "version": VERSION, "bank": BANK.path, "problems": BANK.facets()["meta"]["total"],
                "backup": PUSHER.status if PUSHER else None,
                "progressDb": PROGRESS.path, "imagesCached": images.cached_count(),
                "environment": languages.environment(),
                "solutions": solutions_mod.stats(),
                "sync": SYNC.status(),
            })
        if path == "/api/sync":
            return self._json(SYNC.status())
        if path == "/api/facets":
            out = BANK.facets()
            out["progress"] = self._progress_counts(out["meta"]["total"])
            return self._json(out)
        if path == "/api/problems":
            f, sort, limit, offset, direction = _filters_from_query(q)
            res = BANK.query(f, sort=sort, limit=limit, offset=offset, direction=direction)
            marks = PROGRESS.all()
            for item in res["items"]:
                item["progress"] = marks.get(item["id"])
            return self._json(res)
        if path.startswith("/api/problems/"):
            rest = path[len("/api/problems/"):]
            pid, _, tail = rest.partition("/")
            detail = BANK.detail(pid)
            if not detail:
                return self._error(404, "no problem with id %r" % pid)
            if tail == "neighbours":
                f, sort, _, _, direction = _filters_from_query(q)
                return self._json(BANK.neighbours(pid, f, sort, direction))
            return self._json(_problem_payload(detail))
        if path.startswith("/api/images/"):
            parts = path[len("/api/images/"):].split("/")
            if len(parts) != 2 or not parts[1].isdigit():
                return self._error(400, "expected /api/images/<problem-id>/<n>")
            try:
                blob, ctype, cached = images.get(parts[0], int(parts[1]),
                                                allow_fetch=ALLOW_FETCH)
            except images.ImageError as e:
                return self._error(404, str(e))
            return self._send(200, blob, ctype, {
                "Cache-Control": "public, max-age=604800",
                "X-Image-Source": "cache" if cached else "fetched"})
        if path == "/api/roadmap":
            return self._json(roadmap_mod.listing(BANK, PROGRESS, topics_mod))
        if path == "/api/path":
            return self._json(path_mod.listing(BANK, PROGRESS, fixes_mod, solutions_mod))
        if path == "/api/learn":
            return self._json(learn_mod.listing(topics_mod, PROGRESS))
        if path == "/api/topics":
            return self._json(topics_mod.listing(PROGRESS, BANK))
        if path.startswith("/api/solves/"):
            try:
                row = PROGRESS.solve_code(int(path.rsplit("/", 1)[1]))
            except ValueError:
                row = None
            return self._json(row) if row else self._error(404, "no such solve")
        if path == "/api/today":
            return self._json(today_mod.today(BANK, PROGRESS))
        if path == "/api/drill":
            return self._json(today_mod.drill(BANK, (q.get("exclude") or [""])[0].split(",")))
        if path == "/api/mock":
            return self._json(today_mod.mock(BANK, PROGRESS, (q.get("company") or ["Amazon"])[0]))
        if path == "/api/reviews":
            return self._json(topics_mod.reviews(PROGRESS, BANK))
        if path == "/api/mixed":
            return self._json(topics_mod.mixed_pick(PROGRESS, BANK))
        if path.startswith("/api/subjects/"):
            slug = path[len("/api/subjects/"):].strip("/")
            out = topics_mod.subject_detail(slug, BANK, PROGRESS)
            if out is None:
                return self._error(404, "no subject %r" % slug)
            return self._json(out)
        if path.startswith("/api/topics/"):
            slug = path[len("/api/topics/"):].strip("/")
            out = topics_mod.detail(slug, BANK, PROGRESS)
            if not out:
                return self._error(404, "no topic %r" % slug)
            return self._json(out)
        if path == "/api/progress":
            return self._json({"items": PROGRESS.all(), "stats": PROGRESS.stats()})
        if path == "/api/progress/export":
            return self._json(PROGRESS.export(), extra={
                "Content-Disposition": 'attachment; filename="fastprep-progress.json"'})
        return self._error(404, "no such endpoint")

    # ----------------------------------------------------------------- POST
    def do_POST(self):
        url = urlparse(self.path)
        original = url.path
        url = url._replace(path=self._strip_base(url.path))
        prefix = self._prefix(original, url.path)
        if url.path == "/login":
            return auth.handle_login(self, prefix)
        if not auth.signed_in(self.headers):
            return auth.deny(self, url.path, prefix, original)
        try:
            body = self._body()
        except Exception as e:
            return self._error(400, "bad request body: %s" % e)
        try:
            if url.path == "/api/sync":
                status = SYNC.status()
                if not status["enabled"]:
                    return self._json(dict(status, error="sync is off: %s"
                                           % status.get("reason")), 409)
                started = SYNC.trigger()
                return self._json(dict(SYNC.status(), started=started), 202)
            if url.path.startswith("/api/rust/"):
                return self._ide("rust", url.path[len("/api/rust/"):], body)
            if url.path.startswith("/api/ide/"):
                lang, _, what = url.path[len("/api/ide/"):].partition("/")
                return self._ide(lang, what, body)
            if url.path == "/api/check":
                detail = BANK.detail(body.get("problemId") or "")
                lang = body.get("language") or "cpp"
                if not detail or lang not in ("cpp", "java", "rust", "go", "python") \
                        or not languages.catalogue_has(detail, lang):
                    return self._json({"diagnostics": []})
                if lang == "python":
                    code = body.get("code") or ""
                    return self._json(pycheck.check(code) if len(code) <= runner.MAX_CODE
                                      else {"diagnostics": []})
                if lang == "cpp":
                    return self._json(runner.check_cpp(body.get("code") or "", detail))
                return self._json(compiled.check(lang, body.get("code") or "", detail))
            if url.path == "/api/run":
                return self._run(body)
            if url.path == "/api/fuzz":
                return self._fuzz(body)
            if url.path == "/api/trace":
                return self._trace(body)
            if url.path == "/api/growth":
                return self._growth(body)
            if url.path == "/api/answer":
                return self._answer(body)
            if url.path == "/api/attempts":
                return self._attempts(body)
            if url.path == "/api/match":
                text = str(body.get("text") or "")
                if len(text.strip()) < 8:
                    return self._error(400, "paste a statement, an example, or a function signature")
                limit = max(1, min(25, int(body.get("limit") or 10)))
                out = MATCHER.find(text[:20000], limit)
                # what the reader has done with each hit, so a known problem reads as known
                for r in out["results"]:
                    r["status"] = PROGRESS.get(r["id"]).get("status")
                return self._json(out)
            if url.path == "/api/scratch":
                return self._scratch(body)
            if url.path == "/api/script":
                return self._script(body)
            if url.path.startswith("/api/cases/"):
                return self._cases(url.path[len("/api/cases/"):], body)
            if url.path.startswith("/api/study/"):
                slug = url.path[len("/api/study/"):].strip("/")
                if not topics_mod.index()["bySlug"].get(slug) and slug not in learn_mod.slugs():
                    return self._error(404, "no topic %r" % slug)
                fields = {k: body[k] for k in ("status", "notes", "checked", "scratch", "extra")
                          if k in body}
                return self._json(PROGRESS.topic_update(slug, **fields))
            if url.path.startswith("/api/reviews/"):
                pid = url.path[len("/api/reviews/"):]
                out = PROGRESS.review_done(pid, bool(body.get("passed")))
                if out is None:
                    return self._error(404, "no review scheduled for %r" % pid)
                return self._json(out)
            if url.path.startswith("/api/progress/"):
                pid = url.path[len("/api/progress/"):]
                if not BANK.detail(pid):
                    return self._error(404, "no problem with id %r" % pid)
                fields = {k: body[k] for k in ("status", "bookmarked", "notes", "plan", "postmortem")
                          if k in body}
                if "code" in body and body.get("language"):
                    PROGRESS.save_submission(pid, body["language"], body["code"])
                return self._json(PROGRESS.update(pid, **fields))
            return self._error(404, "no such endpoint")
        except ValueError as e:
            return self._error(400, str(e))
        except Exception:
            traceback.print_exc()
            return self._error(500, "internal error")

    def _cases(self, pid: str, body: dict):
        """Add, edit or delete one of your own test cases for a problem."""
        detail = BANK.detail(pid)
        if not detail:
            return self._error(404, "no problem with id %r" % pid)
        action = (body.get("action") or "add").lower()
        params = [{"name": i["name"], "type": i["type"]}
                  for i in (BANK.runnable_cases(detail) or [{}])[0].get("inputs") or []]
        try:
            if action == "delete":
                PROGRESS.delete_case(int(body["caseId"]))
            elif action == "delete-all":
                PROGRESS.delete_all_cases(pid)
            elif action == "update":
                inputs = _clean_case(body, params)["inputs"] if params and "inputs" in body \
                    else body.get("inputs")
                PROGRESS.update_case(int(body["caseId"]), inputs,
                                     body.get("expected"), body.get("note"))
            elif action == "add":
                # a case with no expected value is still useful: it runs and shows
                # what your code returns, which is how you explore an edge case
                c = _clean_case(body, params) if params else {
                    "inputs": body.get("inputs") or [], "expected": body.get("expected") or "",
                    "note": body.get("note") or ""}
                PROGRESS.add_case(pid, c["inputs"], c["expected"], c["note"])
            elif action == "add-many":
                items = body.get("cases")
                if not isinstance(items, list) or not items:
                    return self._error(400, "cases must be a non-empty list")
                if len(items) > 500:
                    return self._error(400, "at most 500 cases at once")
                clean = []
                for n, c in enumerate(items, 1):
                    try:
                        clean.append(_clean_case(c if isinstance(c, dict) else {}, params))
                    except ValueError as e:
                        return self._error(400, "case %d: %s" % (n, e))
                PROGRESS.add_cases(pid, clean)
            elif action in ("hide", "unhide"):
                keys = body.get("keys") or ([body["key"]] if body.get("key") else None)
                if action == "hide":
                    if not keys:
                        return self._error(400, "no case keys")
                    PROGRESS.hide_cases(pid, [str(k) for k in keys])
                else:
                    PROGRESS.unhide_cases(pid, None if body.get("all") else [str(k) for k in keys or []])
            else:
                return self._error(400, "unknown action %r" % action)
        except ValueError as e:
            return self._error(400, str(e))
        cases, generated = BANK.runnable_cases(detail), solutions_mod.generated_cases(pid)
        _mark_hidden(pid, cases, generated)
        return self._json({"customCases": PROGRESS.cases(pid), "cases": cases,
                           "generatedCases": generated})

    def _fuzz(self, body: dict):
        """Your code against the stored reference, on generated inputs.

        Only offered where a VERIFIED reference exists: fuzzing against an
        unverified one would report disagreements that mean nothing.
        """
        pid = body.get("problemId")
        detail = BANK.detail(pid) if pid else None
        if not detail:
            return self._error(404, "no problem with id %r" % pid)
        if detail.get("practiceFormat") == "tabular":
            return self._error(400, "random testing is for algorithm problems")
        sol = solutions_mod.get(pid, "algorithm", detail.get("functionName"))
        if not sol or not sol.get("verified"):
            return self._error(400, "no verified reference solution for this problem, so "
                                    "there is nothing to compare against")
        cases = BANK.runnable_cases(detail)
        if not cases:
            return self._error(400, "this problem declares no inputs to generate")
        out_type = (detail.get("examples") or [{}])[0].get("outputType") or "int"
        if body.get("language") in ("cpp", "java", "rust", "go"):
            lang = body["language"]
            result = (runner.fuzz_cpp(body.get("code") or "", sol["code"], detail, cases)
                      if lang == "cpp" else
                      compiled.fuzz(lang, body.get("code") or "", sol["code"], detail, cases))
            result["inputNames"] = [i.get("name") for i in cases[0]["inputs"]]
            result["inputTypes"] = [i.get("type") for i in cases[0]["inputs"]]
            result["sandbox"] = runner.sandbox_kind()
            result["caveat"] = ("Inputs come from the problem's examples and types, answers from "
                                "the verified Python reference.")
            return self._json(result)
        result = runner.run_diff(body.get("code") or "", sol["code"],
                                 detail.get("functionName") or "solve",
                                 cases[0]["inputs"], out_type,
                                 trials=int(body.get("trials") or 300),
                                 budget=float(body.get("budget") or 6),
                                 seed=int(body.get("seed") or 1234),
                                 examples=[c["inputs"] for c in cases],
                                 constraints=runner.constraints_text(detail))
        result["inputNames"] = [i.get("name") for i in cases[0]["inputs"]]
        result["inputTypes"] = [i.get("type") for i in cases[0]["inputs"]]
        result["sandbox"] = runner.sandbox_kind()
        result["sandboxNote"] = runner.sandbox_note()
        result["caveat"] = ("Inputs are generated from the declared types only, so some break "
                            "the problem's own rules; any input the reference rejects is "
                            "skipped rather than counted.")
        return self._json(result)

    def _ide(self, lang: str, what: str, body: dict):
        """The editor's language server (rust-analyzer: rustide.py; gopls,
        jdtls, pyright: lsp.py). Every answer is best-effort: an empty one
        tells the editor to use its own completer."""
        code = body.get("code")
        if not isinstance(code, str) or len(code) > runner.MAX_CODE:
            return self._json({"error": "no code"})
        if lang == "rust":
            mod, srv = rustide, rustide.ANALYZER
        elif lsp.get(lang):
            mod, srv = lsp, lsp.get(lang)
        else:
            return self._error(404, "no language server for %r" % lang)
        try:
            line, ch = int(body.get("line") or 0), int(body.get("ch") or 0)
        except (TypeError, ValueError):
            return self._error(400, "line and ch must be numbers")
        if what == "complete":
            return self._json(mod.completions(srv, code, line, ch))
        if what == "resolve":
            return self._json(mod.resolve(srv, code, body.get("item")))
        if what == "hover":
            return self._json(mod.hover(srv, code, line, ch))
        if what == "signature":
            return self._json(mod.signature(srv, code, line, ch))
        if what == "definition":
            return self._json(mod.definition(srv, code, line, ch))
        if what == "actions":
            el, ec = body.get("endLine"), body.get("endCh")
            return self._json(mod.actions(srv, code, line, ch,
                                          int(el) if el is not None else None,
                                          int(ec) if ec is not None else None))
        if what == "status":
            return self._json(srv.status())
        return self._error(404, "no such editor request")

    def _script(self, body: dict):
        """Run the editor's code as a program, for its prints. No cases."""
        pid = body.get("problemId")
        if pid and not BANK.detail(pid):
            return self._error(404, "no problem with id %r" % pid)
        if body.get("language") == "cpp":
            result = runner.run_cpp_script(body.get("code") or "")
        elif body.get("language") in ("java", "rust", "go"):
            result = compiled.script(body["language"], body.get("code") or "")
        else:
            result = runner.run_script(body.get("code") or "")
        result["sandbox"] = runner.sandbox_kind()
        result["sandboxNote"] = runner.sandbox_note()
        return self._json(result)

    def _scratch(self, body: dict):
        pid = body.get("problemId")
        snippet = (body.get("snippet") or "").strip()
        if not snippet:
            return self._error(400, "nothing to evaluate")
        if pid and not BANK.detail(pid):
            return self._error(404, "no problem with id %r" % pid)
        result = runner.run_snippet(body.get("code") or "", snippet)
        result["sandbox"] = runner.sandbox_kind()
        result["sandboxNote"] = runner.sandbox_note()
        return self._json(result)

    @staticmethod
    def _cases_of(pid: str, detail: dict, include: str) -> list:
        """The tests a run uses: the examples, the generated ones and your own,
        without those you removed (a wrong example, a generated case you
        disagree with). A test of yours takes the problem's output type."""
        out_t = ((detail.get("examples") or [{}])[0] or {}).get("outputType") or "int"
        cases = [] if include == "custom" else _visible(pid, BANK.runnable_cases(detail))
        if include == "all":
            for g in _visible(pid, solutions_mod.generated_cases(pid)):
                cases.append({"id": g["id"], "inputs": g["inputs"], "outputType": out_t,
                              "expectedRaw": g["expectedRaw"], "generated": True})
        if include in ("all", "custom"):
            for c in PROGRESS.cases(pid):
                cases.append({"id": "custom-%d" % c["caseId"], "inputs": c["inputs"],
                              "outputType": out_t, "expectedRaw": c["expectedRaw"],
                              "custom": True, "note": c["note"]})
        validator = detail.get("algorithmOutputValidator")
        if validator:
            for c in cases:
                c["validator"] = validator
        return cases

    def _algorithm(self, body: dict):
        """(id, detail) of the algorithm problem a request names, or an error sent."""
        pid = body.get("problemId")
        detail = BANK.detail(pid) if pid else None
        if not detail:
            self._error(404, "no problem with id %r" % pid)
            return pid, None
        if detail.get("practiceFormat") == "tabular":
            self._error(400, "this is a SQL problem: it has no Python function to follow")
            return pid, None
        return pid, detail

    def _trace(self, body: dict):
        """One test of your Python, recorded step by step in the same sandbox.
        The test is one the problem has (caseId) or inputs sent with the request."""
        if (body.get("language") or "python") != "python":
            return self._error(400, "Replay works for Python only.")
        pid, detail = self._algorithm(body)
        if not detail:
            return
        known = self._cases_of(pid, detail, "all")
        wanted = body.get("caseId")
        if wanted is not None:
            if str(wanted).startswith("big-"):
                return self._error(400, "The large hidden tests are too big to replay. "
                                        "Random can find a small input that fails.")
            case = next((c for c in known if str(c["id"]) == str(wanted)), None)
            if case is None:
                return self._error(404, "no test %r for this problem" % wanted)
        else:
            params = [{"name": i["name"], "type": i["type"]}
                      for i in (BANK.runnable_cases(detail) or [{}])[0].get("inputs") or []]
            c = _clean_case(body, params)
            case = {"id": None, "inputs": c["inputs"], "expectedRaw": c["expected"],
                    "outputType": ((detail.get("examples") or [{}])[0] or {}).get("outputType") or "int"}
            if detail.get("algorithmOutputValidator"):
                case["validator"] = detail["algorithmOutputValidator"]
        result = runner.run_trace(body.get("code") or "", case, detail.get("functionName") or "solve")
        result["inputs"] = [[i["name"], i["type"], i["rawValue"][:300]] for i in case["inputs"]]
        result["sandbox"] = runner.sandbox_kind()
        result["sandboxNote"] = runner.sandbox_note()
        return self._json(result)

    def _reference(self, pid: str, detail: dict):
        sol = solutions_mod.get(pid, "algorithm", detail.get("functionName"))
        return sol if sol and sol.get("verified") else None

    def _growth(self, body: dict):
        """How your Python slows down as this problem's own input grows. An empty
        list of points means it could not be measured honestly."""
        pid, detail = self._algorithm(body)
        if not detail:
            return
        sol = self._reference(pid, detail)
        if (body.get("language") or "python") != "python" or not sol:
            return self._json({"points": []})
        return self._json(runner.run_growth(body.get("code") or "", sol["code"], detail,
                                            BANK.runnable_cases(detail)))

    def _answer(self, body: dict):
        """What the verified solution returns for inputs you typed."""
        pid, detail = self._algorithm(body)
        if not detail:
            return
        sol = self._reference(pid, detail)
        if not sol:
            return self._error(400, "no verified solution is stored for this problem")
        params = [{"name": i["name"], "type": i["type"]}
                  for i in (BANK.runnable_cases(detail) or [{}])[0].get("inputs") or []]
        case = {"id": "answer", "inputs": _clean_case(body, params)["inputs"], "expectedRaw": None,
                "outputType": ((detail.get("examples") or [{}])[0] or {}).get("outputType") or "int"}
        out = runner.run_python(sol["code"], [case], detail.get("functionName") or "solve")
        r = (out.get("results") or [{}])[0]
        if out.get("error") or r.get("got") is None:
            return self._json({"error": "The stored solution could not answer this input, so it may "
                                        "break a rule of the problem."})
        return self._json({"expected": r["got"]})

    def _attempts(self, body: dict):
        """Every earlier run and accepted submission of a problem that is stored."""
        pid = body.get("problemId")
        if not pid or not BANK.detail(pid):
            return self._error(404, "no problem with id %r" % pid)
        return self._json(PROGRESS.attempts(pid))

    def _run(self, body: dict):
        pid = body.get("problemId")
        code = body.get("code") or ""
        lang = body.get("language") or "python"
        detail = BANK.detail(pid) if pid else None
        if not detail:
            return self._error(404, "no problem with id %r" % pid)

        catalogue = {l["id"]: l for l in languages.catalogue(detail)}
        spec = catalogue.get(lang)
        if not spec:
            return self._error(400, "unknown language %r for this problem" % lang)
        if not spec["runnable"]:
            return self._error(400, "%s cannot be executed here: %s"
                               % (spec["label"], spec.get("note") or ""))

        if spec["mode"] == "sql":
            result = runner.run_sql(code, detail.get("tabular") or {})
        elif spec["mode"] in ("python", "cpp", "java", "rust", "go"):
            include = (body.get("include") or "all").lower()
            submit = include == "submit"
            if submit:
                include = "all"
            cases = self._cases_of(pid, detail, include)
            if not cases:
                return self._error(400, "nothing to run: this problem has no visible "
                                        "examples left and you have added no cases")
            validator = detail.get("algorithmOutputValidator")
            if spec["mode"] == "cpp":
                result = runner.run_cpp(code, cases, detail)
            elif spec["mode"] in ("java", "rust", "go"):
                result = compiled.run(spec["mode"], code, cases, detail)
            else:
                result = runner.run_python(code, cases, detail.get("functionName") or "solve")
            if submit and result.get("results") is not None:
                result["results"] += self._run_big(pid, detail, spec["mode"], code)
                result["submitted"] = True
            by_id = {str(c["id"]): c for c in cases}
            counts = {"example": 0, "generated": 0, "custom": 0}
            for r in result.get("results") or []:
                if r.get("big"):
                    r["label"] = "Large hidden test " + str(r["id"]).replace("big-", "")
                    continue
                src0 = by_id.get(str(r.get("id"))) or {}
                kind = "custom" if src0.get("custom") else "generated" if src0.get("generated") else "example"
                counts[kind] += 1
                r["kind"] = kind
                r["label"] = {"example": "Example %d", "generated": "Extra test %d",
                              "custom": "Your case %d"}[kind] % counts[kind]
                r["inputs"] = [[i.get("name"), (i.get("rawValue") or "")[:300]]
                               for i in src0.get("inputs") or []]
                src = by_id.get(str(r.get("id"))) or {}
                r["custom"] = bool(src.get("custom"))
                r["generated"] = bool(src.get("generated"))
                if src.get("note"):
                    r["note"] = src["note"]
                if not src.get("expectedRaw") and not validator:
                    r["ok"] = None            # nothing to compare against: informational
                    r["expected"] = None
        else:
            return self._error(400, "%s is not executable here" % spec["label"])

        results = result.get("results") or []
        judged = [r for r in results if r.get("ok") is not None]
        passed = sum(1 for r in judged if r.get("ok"))
        PROGRESS.save_submission(pid, lang, code,
                                 passed if results else None,
                                 len(results) if results else None)
        if result.get("submitted"):
            res_all = result.get("results") or []
            accepted = (judged and passed == len(judged)
                        and not any(r.get("ok") is False for r in res_all))
            result["accepted"] = bool(accepted)
            if accepted and not (body.get("mock")):
                after = PROGRESS.mark_solved(pid, lang, code)
                result["review"] = after.get("review")
                result["status"] = after.get("status")
        result.update({
            "passed": passed, "total": len(judged),
            "sandbox": runner.sandbox_kind(),
            "sandboxNote": runner.sandbox_note(),
            "disclaimer": "These are the problem's VISIBLE examples only. This bank "
                          "ships no hidden tests and no reference solution, so passing "
                          "them does not mean your solution is correct.",
        })
        return self._json(result)

    _BIG: dict = {}

    def _big_cases(self, pid: str, detail: dict) -> list:
        """Large inputs scaled from the examples, with the verified reference's
        answer and time. Built on the first Submit, then kept in memory."""
        if pid in self._BIG:
            return self._BIG[pid]
        sol = solutions_mod.get(pid, "algorithm", detail.get("functionName"))
        out = []
        if sol and sol.get("verified"):
            out_t = ((detail.get("examples") or [{}])[0] or {}).get("outputType") or "int"
            raw = bigcases.build(detail, BANK.runnable_cases(detail))
            probe = [{"id": "big-%d" % (k + 1), "inputs": inp, "outputType": out_t,
                      "expectedRaw": None} for k, inp in enumerate(raw)]
            if probe:
                ref = runner.run_python(sol["code"], probe, detail.get("functionName") or "solve")
                for c, r in zip(probe, ref.get("results") or []):
                    if r.get("error") or r.get("got") is None or (r.get("ms") or 0) > 4000:
                        continue          # the reference itself balked: the input broke a rule
                    out.append(dict(c, expectedRaw=r["got"], refMs=r.get("ms") or 0))
        self._BIG[pid] = out
        return out

    def _run_big(self, pid: str, detail: dict, mode: str, code: str) -> list:
        big = self._big_cases(pid, detail)
        if not big:
            return []
        if mode == "cpp":
            res = runner.run_cpp(code, [dict(c) for c in big], detail)
        elif mode in ("java", "rust", "go"):
            res = compiled.run(mode, code, [dict(c) for c in big], detail)
        else:
            res = runner.run_python(code, [dict(c) for c in big], detail.get("functionName") or "solve")
        got = {str(r.get("id")): r for r in res.get("results") or []}
        out = []
        for c in big:
            n = max((len(i["rawValue"]) for i in c["inputs"]), default=0)
            # compiled languages are judged on time spent inside your function
            # (the JVM's start-up is not counted), Python on its own pace
            limit = (max(1000, 3 * c["refMs"]) if mode in ("cpp", "rust", "go") else
                     max(1500, 4 * c["refMs"]) if mode == "java" else max(2000, 5 * c["refMs"]))
            r = got.get(c["id"]) or {}
            entry = {"id": c["id"], "big": True, "ms": r.get("ms"), "limitMs": round(limit),
                     "note": "large hidden test (input about %s characters)" % format(n, ",")}
            if not r or r.get("timeout") or (res.get("timeout") and not r.get("ms")):
                entry.update(ok=False, error="too slow: it did not finish within the time limit "
                                             "on a large input. Look for a faster algorithm.")
            elif r.get("error") and r.get("ms") is None:
                entry.update(ok=False, error=r["error"][:1500])
            elif (r.get("ms") or 0) > limit:
                entry.update(ok=False, error="too slow: %d ms on a large input (limit %d ms; the "
                                             "reference takes %d ms)" % (r["ms"], limit, c["refMs"]))
            elif r.get("ok"):
                entry.update(ok=True)
            else:
                # the scaled input may break a rule only the statement states,
                # so a different answer is shown, not counted against you
                entry.update(ok=None, error="your answer differs from the reference on this large "
                                            "input. The input was scaled up automatically and may "
                                            "break a rule of the statement, so this is not counted; "
                                            "check it if your solution makes assumptions.")
            out.append(entry)
        return out

    @staticmethod
    def _progress_counts(total: int) -> dict:
        """Counts for the progress facet. `none` means "no status anywhere in
        the bank", not "a row in progress.db whose status is null"."""
        stats = PROGRESS.stats()
        with_status = PROGRESS.conn.execute(
            "SELECT COUNT(*) FROM progress WHERE status IS NOT NULL").fetchone()[0]
        stats["none"] = total - with_status
        stats[""] = total
        return stats

    def _index(self):
        """index.html with the first screen's data inlined.

        Without this the page paints empty and then fills in after two round
        trips; with it the list is there in the first frame (and a headless
        screenshot shows something).
        """
        with open(os.path.join(STATIC, "index.html"), "r", encoding="utf-8") as f:
            html = f.read()
        q = parse_qs(urlparse(self.path).query)
        try:
            f_, sort, limit, offset, direction = _filters_from_query(q)
            listing = BANK.query(f_, sort=sort, limit=limit, offset=offset,
                                 direction=direction)
            marks = PROGRESS.all()
            for item in listing["items"]:
                item["progress"] = marks.get(item["id"])
            facets = BANK.facets()
            facets["progress"] = self._progress_counts(facets["meta"]["total"])
            boot = {"facets": facets, "list": listing,
                    "environment": languages.environment(),
                    "logos": _logos(),
                    # named in the page so a badge that says "saved" can say
                    # WHERE - the one thing that tells you at a glance whether
                    # the tab is talking to the server you are watching
                    "progressDb": PROGRESS.path}
            wanted = (q.get("id") or [""])[0]
            if wanted:
                detail = BANK.detail(wanted)
                if detail:
                    boot["detail"] = _problem_payload(detail)
            # the study space paints on the first frame too, rather than
            # flashing an empty pane while it fetches its own chapter
            study = (q.get("study") or [""])[0]
            if study:
                boot["topics"] = topics_mod.listing(PROGRESS, BANK)
                boot["reviews"] = topics_mod.reviews(PROGRESS, BANK)
                if study.startswith("subject:"):
                    boot["subject"] = topics_mod.subject_detail(
                        study[len("subject:"):], BANK, PROGRESS)
                elif study != "all":
                    boot["topic"] = topics_mod.detail(study, BANK, PROGRESS)
        except Exception:
            traceback.print_exc()
            boot = None
        tag = ("<script>window.__BOOT__=%s;</script>"
               % json.dumps(boot).replace("</", "<\\/")) if boot else ""
        html = html.replace("<script src=\"app.js\"></script>",
                            tag + "\n<script src=\"app.js\"></script>")
        # every local script and stylesheet carries the version, so a deploy
        # can never leave a browser running yesterday's file in today's page
        html = re.sub(r'((?:src|href)="(?!https?:|//|data:)[^"?#]+\.(?:js|css))"',
                      r'\1?v=%s"' % VERSION, html)
        html = html.replace("<head>", "<head><script>window.__V__=%s</script>"
                            % json.dumps(VERSION), 1)
        return self._send(200, html.encode("utf-8"), "text/html; charset=utf-8",
                          {"Cache-Control": "no-cache"})

    # --------------------------------------------------------------- static
    def _static(self, path: str):
        if path in ("/", ""):
            path = "/index.html"
        if path == "/index.html":
            return self._index()
        rel = os.path.normpath(path.lstrip("/")).replace("\\", "/")
        if rel.startswith(".."):
            return self._error(403, "no")
        full = os.path.join(STATIC, rel)
        if not os.path.isfile(full):
            return self._error(404, "not found")
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        with open(full, "rb") as f:
            blob = f.read()
        return self._send(200, blob, ctype, {"Cache-Control": "no-cache"})


# --------------------------------------------------------------------------
def _prefetch(bank: fpdb.Bank) -> int:
    pairs = []
    for r in bank.conn.execute(
            "SELECT id, json_extract(detail_json,'$.sourceImages') si FROM problems "
            "WHERE json_array_length(json_extract(detail_json,'$.sourceImages')) > 0"):
        for n, _ in enumerate(json.loads(r["si"])):
            if not os.path.exists(images.cache_path(r["id"], n)):
                pairs.append((r["id"], n))
    if not pairs:
        print("every source image is already cached (%d files)" % images.cached_count())
        return 0
    print("fetching %d image(s) at %.0f req/s - about %d min"
          % (len(pairs), images.RATE, round(len(pairs) / images.RATE / 60) or 1))
    done, failed = images.prefetch(pairs)
    print("done: %d cached, %d failed" % (done, failed))
    return 1 if failed else 0


def _every(seconds: float) -> str:
    return ("%gh" % (seconds / 3600)) if seconds >= 3600 else \
           ("%gmin" % (seconds / 60)) if seconds >= 60 else ("%gs" % seconds)


def _lock_down(data_dir: str) -> None:
    """When the server is root, user code runs as `nobody` (runner.py); keep
    your progress out of its reach: 0700 directory, 0600 files."""
    if not (hasattr(os, "geteuid") and os.geteuid() == 0):
        return
    os.umask(0o077)
    try:
        os.chmod(data_dir, 0o700)
        for name in os.listdir(data_dir):
            p = os.path.join(data_dir, name)
            if os.path.isfile(p):
                os.chmod(p, 0o600)
    except OSError as e:
        print("  warning: could not restrict %s: %s" % (data_dir, e))


def main() -> int:
    global BANK, PROGRESS, ALLOW_FETCH, SYNC, MATCHER
    ap = argparse.ArgumentParser(description=__doc__,
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--db", default=fpdb.DEFAULT_DB, help="the FastPrep bank (read-only)")
    ap.add_argument("--progress-db", default=progress_mod.DEFAULT_PATH)
    ap.add_argument("--image-cache", default=None,
                    help="where to keep fetched source screenshots "
                         "(default: cache/images next to this file)")
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8900)
    ap.add_argument("--open", action="store_true", help="open a browser")
    ap.add_argument("--base-path", default=os.environ.get("FP_BASE_PATH", ""),
                    help="mount point, when a reverse proxy forwards the prefix "
                         "verbatim: --base-path /site")
    ap.add_argument("--offline", action="store_true",
                    help="never fetch images; serve only what is cached")
    ap.add_argument("--no-sync", action="store_true",
                    help="never pull new problems into the bank in the background")
    ap.add_argument("--sync-interval", type=float,
                    default=float(os.environ.get("FP_SYNC_INTERVAL") or banksync.DEFAULT_INTERVAL),
                    help="seconds between background checks for new problems "
                         "(default %d; env FP_SYNC_INTERVAL)" % banksync.DEFAULT_INTERVAL)
    ap.add_argument("--sync-export", default=None,
                    help="JSON export to keep in step with the bank "
                         "(default: all_problems.json beside it, when present)")
    ap.add_argument("--topic-index", default=topics_mod.INDEX_PATH,
                    help="the study space's topic map, rebuilt after a sync brings "
                         "in new problems (default: topics/INDEX.json)")
    ap.add_argument("--prefetch-images", action="store_true",
                    help="download every uncached source image, then exit")
    ap.add_argument("--selftest", action="store_true", help="run the tests, then exit")
    args = ap.parse_args()

    if args.selftest:
        import unittest
        loader = unittest.TestLoader()
        suite = loader.discover(os.path.join(HERE, "tests"), top_level_dir=HERE)
        ok = unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful()
        return 0 if ok else 1

    global BASE_PATH
    trimmed = (args.base_path or "").strip("/")
    BASE_PATH = "/" + trimmed if trimmed else ""
    if args.image_cache:
        images.set_cache_dir(args.image_cache)
    topics_mod.INDEX_PATH = os.path.abspath(args.topic_index)
    os.makedirs(os.path.dirname(os.path.abspath(args.progress_db)) or ".", exist_ok=True)
    BANK = fpdb.Bank(args.db)
    restored = hfsync.restore(args.progress_db)
    PROGRESS = progress_mod.Progress(args.progress_db)
    global PUSHER
    if hfsync.enabled():
        PUSHER = hfsync.Pusher(args.progress_db).start()
        print("  backup    progress %s; pushed to GitHub every %d s" % (restored, hfsync.EVERY))
    _lock_down(os.path.dirname(os.path.abspath(args.progress_db)))
    MATCHER = match_mod.Matcher(BANK, topics_mod)
    ALLOW_FETCH = not args.offline

    if args.prefetch_images:
        return _prefetch(BANK)

    meta = BANK.facets()["meta"]
    env = languages.environment()
    url = "http://%s:%d/" % (args.host, args.port)
    print("FastPrep practice")
    print("  bank      %s  (read-only, %d problems, newest sighting %s)"
          % (BANK.path, meta["total"], meta["latest"]))
    print("  progress  %s" % PROGRESS.path)
    if BASE_PATH:
        print("  mounted   under %s (the proxy is expected to forward that prefix)" % BASE_PATH)
    print("  sandbox   %s   python=yes java=%s pandas=%s   %ds wall / %ds cpu / %d MB"
          % (env["sandbox"], "yes" if env["java"] else "no",
             "yes" if env["pandas"] else "no",
             env["wallTimeout"], env["cpuSeconds"], env["memoryMB"]))
    if env["sandbox"] == "bubblewrap-shared-net":
        print("  WARNING   this machine will not let the sandbox create its own network")
        print("            namespace (bwrap: loopback: Failed RTM_NEWADDR), so user code")
        print("            SHARES this host's network. Everything else is still isolated.")
        print("            In Docker this is what security_opt: seccomp/apparmor is for.")
    elif env["sandbox"] != "bubblewrap":
        print("  WARNING   no working bwrap here: user code runs in a plain subprocess")
        print("            with resource limits only - no namespace isolation.")
    print("  images    %d cached in %s, fetching %s"
          % (images.cached_count(), images.CACHE_DIR,
             "enabled" if ALLOW_FETCH else "disabled"))
    if args.offline or args.no_sync:
        SYNC = banksync.DisabledSync("--offline" if args.offline else "--no-sync")
        print("  sync      off (%s)" % SYNC.reason)
    else:
        SYNC = banksync.BankSync(
            BANK.path, bank=BANK, progress=PROGRESS, interval=args.sync_interval,
            base=os.environ.get("FASTPREP_BASE", banksync.fastprep.BASE),
            export_path=args.sync_export or banksync.default_export_path(BANK.path),
            topic_index=topics_mod.INDEX_PATH).start()
        print("  sync      checking %s for new problems now and every %s"
              % (SYNC.base, _every(args.sync_interval)))
    sol = solutions_mod.stats()
    print("  solutions %d stored, %d verified against their visible examples (of %d targeted)"
          % (sol["stored"], sol["verified"], sol["targeted"]))
    print("  login     %s" % ("password required (FP_PASSWORD)" if auth.enabled()
                               else "open: no FP_PASSWORD set"))
    print("\n  -> %s\n" % url)

    compiled.prepare_go()
    # rust-analyzer takes a few seconds to load the standard library; start it
    # now so the first Rust completion doesn't wait for that
    if compiled.runnable("rust") and rustide.RA and os.environ.get("FP_RUST_IDE", "1") != "0":
        rustide.ANALYZER.start_async()
    lsp.start_all()                 # gopls, jdtls, pyright (FP_IDE=0: none)
    httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    httpd.daemon_threads = True
    threading.Thread(target=_watchdog, args=(args.port,), name="watchdog", daemon=True).start()
    if args.open:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nbye")
    finally:
        SYNC.stop()
        httpd.server_close()
    return 0


def _watchdog(port: int):
    """A server that stops answering ends itself, so Docker starts a new one,
    after printing where every thread was stuck to the log (docker logs).

    It asks /api/health every 15 s; each answer re-arms faulthandler's timer
    (FP_WATCHDOG seconds, 180 by default; 0 = off). That timer runs in C, so it
    still fires when no Python thread can run at all. `docker kill -s USR1`
    prints the same stacks on demand, without stopping anything."""
    import faulthandler
    import signal
    import urllib.request
    faulthandler.register(signal.SIGUSR1, all_threads=True)
    limit = int(os.environ.get("FP_WATCHDOG", "180") or 0)
    if limit <= 0:
        return
    while True:
        try:
            with urllib.request.urlopen("http://127.0.0.1:%d/api/health" % port, timeout=20) as r:
                if r.status == 200:
                    faulthandler.dump_traceback_later(limit, exit=True)
        except Exception:                               # noqa: BLE001
            pass                                        # the timer keeps running
        time.sleep(15)


if __name__ == "__main__":
    sys.exit(main())
