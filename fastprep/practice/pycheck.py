"""Python's checker for the editor: what pyright (types, names, syntax) and
ruff (likely bugs) find in your code, before you run it.

  pyright  the language server behind Python completion (idespecs.py), so
           its answer is already warm: undefined names, wrong calls and
           attributes, syntax errors, a path that returns nothing
  ruff     unused variables, mutable default arguments, `is` with a literal,
           shadowed loop variables... with its exact fixes for Ctrl+.

Either one alone still answers; with neither, Python's own parser gives the
syntax errors.
"""

from __future__ import annotations

import ast
import json
import shutil
import subprocess

import lsp

RUFF = shutil.which("ruff")

# likely bugs, not style: pyflakes, bugbear, pylint's errors and a few warnings
SELECT = ["F", "E9", "B", "PLE", "PLW0120", "PLW0127", "PLW0128", "PLW0129", "PLW0131", "PLW0177",
          "PLW0211", "PLW0602", "PLW0711", "PLW1641", "PLW3301", "E711", "E712", "E721"]
# the starter's own `from typing import List, Optional` would be flagged; star imports are fine here
IGNORE = ["F401", "F403", "F405", "B905", "B904", "B008", "B018", "RUF013"]
ERRORS = ("F821", "F822", "F823", "F701", "F702", "F704", "F706", "F707", "PLE", "E9")


def _ruff(code: str, pyright_up: bool) -> list:
    if not RUFF:
        return []
    ignore = IGNORE + (["F821", "F811"] if pyright_up else [])
    try:
        p = subprocess.run([RUFF, "check", "--isolated", "--no-cache", "--quiet", "--exit-zero",
                            "--output-format=json", "--target-version", "py312",
                            "--stdin-filename", "solution.py",
                            "--select", ",".join(SELECT), "--ignore", ",".join(ignore),
                            "--config", 'builtins = ["TreeNode", "ListNode"]', "-"],
                           input=code, capture_output=True, text=True, timeout=10,
                           env={"PATH": "/usr/bin:/bin", "HOME": "/tmp"})
        found = json.loads(p.stdout or "[]")
    except Exception:
        return []
    out = []
    for f in found:
        rule = f.get("code")
        if rule in (None, "invalid-syntax", "E999"):   # a syntax error
            if pyright_up:
                continue                               # pyright already says it
            rule = "syntax"
        loc, end = f.get("location") or {}, f.get("end_location") or {}
        fixes = []
        fx = f.get("fix") or {}
        if fx.get("edits") and fx.get("applicability") in ("safe", "unsafe"):
            fixes.append({"title": fx.get("message") or "apply ruff's fix", "edits": [
                {"from": [e["location"]["row"] - 1, e["location"]["column"] - 1],
                 "to": [e["end_location"]["row"] - 1, e["end_location"]["column"] - 1],
                 "text": e.get("content") or ""} for e in fx["edits"]]})
        msg = f.get("message") or ""
        if fixes:
            msg += "\nCtrl+. to fix: " + fixes[0]["title"]
        out.append({"line": loc.get("row", 1), "col": loc.get("column", 1),
                    "endLine": end.get("row", loc.get("row", 1)), "endCol": end.get("column", loc.get("column", 1)),
                    "severity": "error" if rule == "syntax" or rule.startswith(ERRORS) else "warning",
                    "message": "[%s] %s" % (rule, msg) if rule != "syntax" else msg,
                    "fixes": fixes, "lint": rule, "source": "ruff"})
    return out


def _syntax(code: str) -> list:
    try:
        ast.parse(code)
    except SyntaxError as e:
        return [{"line": e.lineno or 1, "col": e.offset or 1, "severity": "error",
                 "message": e.msg, "lint": "syntax"}]
    return []


DOCSTRING = ('"' * 3, "'" * 3)


def _stub(code: str, line: int) -> bool:
    """Is the function defined on `line` (1-based) still a stub (only pass,
    `...`, comments, a docstring)? The starter is; it needn't return yet."""
    lines = code.split("\n")
    if not (0 < line <= len(lines)):
        return False
    k = line - 1
    while k < len(lines) and not lines[k].split("#")[0].rstrip().endswith(":"):
        k += 1                                          # a signature over several lines
    indent = len(lines[line - 1]) - len(lines[line - 1].lstrip())
    for body in lines[k + 1:]:
        t = body.strip()
        if not t or t.startswith("#"):
            continue
        if len(body) - len(body.lstrip()) <= indent:
            break
        if t not in ("pass", "...") and not t.startswith(DOCSTRING):
            return False
    return True


def check(code: str) -> dict:
    srv = lsp.get("python")
    found = lsp.diagnostics(srv, code, timeout=4) if srv else None
    pyright_up = found is not None
    out = [d for d in found or []
           if not (d.get("lint") == "reportReturnType" and "must return value" in d["message"]
                   and _stub(code, d["line"]))]
    out += _ruff(code, pyright_up)
    if not pyright_up and not RUFF:
        out = _syntax(code)
    seen, uniq = set(), []
    for d in out:
        key = (d["line"], d["message"].split("\n")[0])
        if key not in seen:
            seen.add(key)
            uniq.append(d)
    uniq.sort(key=lambda d: (d["severity"] != "error", d["line"], d.get("col", 1)))
    return {"diagnostics": uniq[:60]}
