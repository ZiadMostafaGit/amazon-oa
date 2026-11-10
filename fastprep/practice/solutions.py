"""The reference-solution store.

One file per problem under solutions/, named by problem id: `<id>.py` for an
algorithm problem, `<id>.sql` for a tabular one. The bank ships no solutions
and no hidden tests, so a solution is only ever offered after it has been run
against that problem's visible examples - `tools/verify.py --all` records the
outcome in solutions/VERIFIED.json, and anything not in there is presented as
unverified.
"""

from __future__ import annotations

import json
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
DIR = os.path.join(HERE, "solutions")
INDEX = os.path.join(DIR, "VERIFIED.json")
MANIFEST = os.path.join(DIR, "MANIFEST.json")


def path_for(pid: str, fmt: str = "algorithm") -> str:
    return os.path.join(DIR, "%s%s" % (pid, ".sql" if fmt == "tabular" else ".py"))


def _index() -> dict:
    try:
        with open(INDEX, "r", encoding="utf-8") as f:
            return json.load(f).get("problems", {})
    except (FileNotFoundError, json.JSONDecodeError):
        return {}


_TOP_DEF = re.compile(r"^def\s+([A-Za-z_]\w*)\s*\(", re.M)


def heal(code: str, function: str | None) -> str:
    """Keep a reference working when FastPrep renames the entry point.

    A sync can turn `solve(...)` into `groupAnagrams(...)`; the logic is the
    same, only the name moved. When the expected name is not defined, the
    last public top-level function (helpers come first, the answer last) is
    aliased to it.
    """
    if not function or not code or re.search(r"^def\s+%s\s*\(" % re.escape(function), code, re.M) \
            or re.search(r"^%s\s*=" % re.escape(function), code, re.M):
        return code
    public = [n for n in _TOP_DEF.findall(code) if not n.startswith("_")]
    if not public:
        return code
    target = "solve" if "solve" in public else public[-1]
    return code.rstrip("\n") + "\n\n\n%s = %s  # renamed upstream\n" % (function, target)


def get(pid: str, fmt: str = "algorithm", function: str | None = None) -> dict | None:
    """The stored solution for a problem, with its verification state."""
    path = path_for(pid, fmt)
    if not os.path.exists(path):
        return None
    with open(path, "r", encoding="utf-8") as f:
        code = f.read()
    if fmt != "tabular":
        code = heal(code, function)
    entry = _index().get(pid) or {}
    return {
        "code": code,
        "language": "sql" if path.endswith(".sql") else "python",
        "verified": bool(entry.get("ok")),
        "cases": entry.get("cases"),
        "checkedAt": entry.get("checkedAt"),
        "note": entry.get("note"),
    }


CASES = os.path.join(DIR, "cases")


def generated_cases(pid: str) -> list:
    """Extra cases derived from a verified reference (see tools/cases.py).

    They are returned in the runner's case shape, tagged so the app can label
    them: their expected values are the reference's behaviour, not a judge's.
    """
    # expectations from a reference that no longer passes the problem's own
    # examples (the problem changed upstream) would mark right answers wrong
    if not _index().get(pid, {}).get("ok"):
        return []
    path = os.path.join(CASES, pid + ".json")
    try:
        with open(path, "r", encoding="utf-8") as f:
            blob = json.load(f)
    except (FileNotFoundError, json.JSONDecodeError):
        return []
    out = []
    for n, c in enumerate(blob.get("cases") or [], 1):
        out.append({"id": "gen-%d" % n, "inputs": c["inputs"],
                    "expectedRaw": c["expectedRaw"], "generated": True,
                    "from": blob.get("from"), "generatedAt": blob.get("generatedAt")})
    return out


def verified_ids() -> set:
    """Problem ids with a solution that passed its visible examples."""
    return {pid for pid, v in _index().items() if v.get("ok")}


def stats() -> dict:
    idx = _index()
    have = sum(1 for n in os.listdir(DIR) if n.endswith((".py", ".sql"))) if os.path.isdir(DIR) else 0
    try:
        with open(MANIFEST, "r", encoding="utf-8") as f:
            targeted = json.load(f).get("count", 0)
    except (FileNotFoundError, json.JSONDecodeError):
        targeted = 0
    generated = len(os.listdir(CASES)) if os.path.isdir(CASES) else 0
    return {"stored": have, "verified": sum(1 for v in idx.values() if v.get("ok")),
            "targeted": targeted, "withGeneratedCases": generated}


CPP_DIR = os.path.join(DIR, "cpp")


def get_cpp(pid: str) -> str | None:
    """The C++ reference, only when tools/verify_cpp.py passed it."""
    try:
        with open(os.path.join(CPP_DIR, "VERIFIED.json"), "r", encoding="utf-8") as f:
            ok = (json.load(f).get("problems", {}).get(pid) or {}).get("ok")
    except (OSError, ValueError):
        return None
    path = os.path.join(CPP_DIR, pid + ".cpp")
    if not ok or not os.path.exists(path):
        return None
    with open(path, "r", encoding="utf-8") as f:
        return f.read()
