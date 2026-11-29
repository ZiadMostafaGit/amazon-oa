"""Interview priority: which problems are worth your time first.

A 0-100 score per problem from five things, each 0..1:

  company   35%  how likely that company is to send YOU an OA or interview
                 (priority/companies.json, editable)
  asked     25%  how often it is reported (log scale, 20+ sightings = full),
                 plus a bonus when the same question shows up at several companies
  recent    20%  how fresh the newest sighting is (halves every ~4 months)
  stage     10%  OA 1.0, phone screen .85, onsite .7
  fit       10%  new grad / intern and software-engineer roles first

Scores are computed once per process (they depend on today's date) and kept
in memory; nothing is written to the bank, which sync owns.
"""
from __future__ import annotations

import datetime as _dt
import json
import math
import os
import re

HERE = os.path.dirname(os.path.abspath(__file__))
CONFIG = os.path.join(HERE, "priority", "companies.json")

W = {"company": .35, "asked": .25, "recent": .20, "stage": .10, "fit": .10}
STAGE = {"OA": 1.0, "PHONE SCREEN": .85, "ONSITE INTERVIEW": .7}


def load_tiers(path: str = CONFIG) -> tuple[dict, dict]:
    with open(path) as f:
        cfg = json.load(f)
    tier = {}
    for t, names in cfg["tiers"].items():
        for n in names:
            tier.setdefault(n.lower(), t)
    return tier, cfg["weights"]


def norm_title(t: str) -> str:
    t = re.sub(r"\(.*?\)", " ", (t or "").lower())
    t = re.sub(r"\b(amazon|google|meta|microsoft|oa|question|problem|the|a|an)\b", " ", t)
    return " ".join(re.findall(r"[a-z0-9]+", t))


def _days(date: str | None, today: _dt.date) -> float | None:
    try:
        return max(0, (today - _dt.date.fromisoformat((date or "")[:10])).days)
    except ValueError:
        return None


def score_row(r: dict, tier: dict, weights: dict, spread: int, today: _dt.date) -> tuple[int, list]:
    why = []
    company = r.get("company") or ""
    t = tier.get(company.lower(), "other")
    c = float(weights.get(t, weights.get("other", .35)))
    why.append("%s (tier %s)" % (company, t) if t != "other" else company or "unknown company")

    seen = int(r.get("seen_count") or 0)
    asked = min(1.0, math.log1p(seen) / math.log1p(20))
    if spread > 1:
        asked = min(1.0, asked + .1 * (spread - 1))
        why.append("asked at %d companies" % spread)
    if seen > 1:
        why.append("reported %d times" % seen)

    d = _days(r.get("last_seen_max"), today)
    recent = 0.0 if d is None else 0.5 ** (d / 120)
    if d is not None:
        why.append("seen today" if d == 0 else "seen %d days ago" % d if d < 60 else
                   "seen %d months ago" % round(d / 30))

    stages = json.loads(r.get("problem_types") or "[]")
    stage = max([STAGE.get(s, .6) for s in stages] or [.6])
    if stages:
        why.append(" / ".join({"OA": "OA", "PHONE SCREEN": "phone", "ONSITE INTERVIEW": "onsite"}.get(s, s)
                              for s in stages))

    emp = json.loads(r.get("employment_types") or "[]")
    roles = json.loads(r.get("target_roles") or "[]")
    lvl = 1.0 if ({"NEW GRAD", "INTERN"} & set(emp)) else .75
    role = 1.0 if (not roles or "software_engineer" in roles) else .5
    fit = (lvl + role) / 2
    if lvl == 1.0:
        why.append("new grad / intern")

    s = (W["company"] * c + W["asked"] * asked + W["recent"] * recent +
         W["stage"] * stage + W["fit"] * fit)
    return round(100 * s), why


def compute(conn, today: _dt.date | None = None, path: str = CONFIG) -> dict:
    """{id: (score, reasons)} for every problem in the bank."""
    today = today or _dt.date.today()
    tier, weights = load_tiers(path)
    rows = [dict(r) for r in conn.execute(
        "SELECT id, title, company, seen_count, last_seen_max, problem_types, "
        "employment_types, target_roles FROM problems")]
    companies: dict[str, set] = {}
    for r in rows:
        companies.setdefault(norm_title(r["title"]), set()).add(r["company"])
    out = {}
    for r in rows:
        k = norm_title(r["title"])
        spread = len(companies.get(k, ())) if len(k) >= 8 else 1
        out[r["id"]] = score_row(r, tier, weights, spread, today)
    return out
