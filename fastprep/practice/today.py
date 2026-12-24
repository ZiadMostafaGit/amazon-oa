"""The Today page, pattern drills and mock OAs: what to do now, built from
what is already stored (the KHATT schedule, spaced re-solves, run history,
post-mortems) rather than from anything new to keep up to date."""

from __future__ import annotations

import collections
import html
import json
import os
import random
import re
import time

import fixes
import solutions
import topics

HERE = os.path.dirname(os.path.abspath(__file__))
ROADMAP = os.path.join(HERE, "roadmap", "ROADMAP.json")
DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "optional"]
MISTAKE_NAMES = {"misread": "misread the problem", "wrong-tool": "picked the wrong technique",
                 "wrong-state": "wrong state or invariant", "off-by-one": "off-by-one",
                 "edge-case": "missed an edge case", "complexity": "too slow",
                 "bug": "implementation bug", "none": "no mistake"}


def _roadmap():
    try:
        return json.load(open(ROADMAP))
    except (OSError, ValueError):
        return {"nodes": []}


def _title(bank, pid):
    d = bank.detail(pid) or {}
    return d.get("title") or pid, (d.get("difficulty") or "").lower(), d.get("company") or ""


def _text(s: str) -> str:
    s = re.sub(r"<[^>]+>", " ", s or "")
    return re.sub(r"\s+", " ", html.unescape(s)).strip()


def today(bank, progress) -> dict:
    marks = progress.all()
    solved = {p for p, v in marks.items() if v.get("status") == "solved"}
    tried = {p for p, v in marks.items() if v.get("status")}

    # 1. the plan: the next unsolved KHATT problems, in schedule order
    khatt = {}
    try:
        khatt = json.load(open(fixes.KHATT))
    except (OSError, ValueError):
        pass
    order = sorted(khatt.items(), key=lambda kv: (kv[1].get("week", 99),
                                                   DAYS.index(kv[1].get("day")) if kv[1].get("day") in DAYS else 9))
    plan, week = [], None
    for pid, v in order:
        if pid in solved or not bank.detail(pid):
            continue
        if week is None:
            week = v.get("week")
        if v.get("week") != week and len(plan) >= 3:
            break
        t, diff, co = _title(bank, pid)
        plan.append({"id": pid, "title": t, "difficulty": diff, "company": co,
                     "week": v.get("week"), "day": v.get("day"), "label": v.get("label"),
                     "node": v.get("node"), "tried": pid in tried})
        if len(plan) >= 6:
            break
    done_in_plan = sum(1 for p in khatt if p in solved)

    # the whole plan, one entry per week that has problems
    by_week = {}
    for pid, v in order:
        w = by_week.setdefault(v.get("week"), {"week": v.get("week"), "total": 0, "solved": 0,
                                               "labels": collections.Counter()})
        w["total"] += 1
        w["solved"] += pid in solved
        w["labels"][v.get("label") or ""] += 1
    weeks = [dict(w, labels=[k for k, _ in w["labels"].most_common(2) if k]) for w in by_week.values()]

    # 2. what to read: the chapter behind the first planned problem
    R = _roadmap()
    nodes = {n["id"]: n for n in R.get("nodes", [])}
    tp = progress.topics_all()
    read = None
    for p in plan:
        nd = nodes.get(p.get("node") or "")
        if not nd:
            continue
        for slug in nd.get("chapters") or []:
            if (tp.get(slug) or {}).get("status") != "done":
                titles = {t["slug"]: t["title"] for t in topics.index().get("topics", [])}
                read = {"slug": slug, "title": titles.get(slug) or slug.replace("-", " "),
                        "node": nd["title"], "status": (tp.get(slug) or {}).get("status")}
                break
        if read:
            break

    # 3. re-solves that are owed
    due = topics.reviews(progress, bank)

    # 4. where you are weak: per topic, runs that failed vs passed; mistakes named
    node_of = {it["id"]: n["id"] for n in R.get("nodes", []) for it in n["ladder"]}
    pattern_of = {}
    runs = collections.defaultdict(lambda: [0, 0])          # node -> [failed runs, clean runs]
    days = set()
    for pid, passed, total, at in progress.conn.execute(
            "SELECT problem_id, passed, total, ran_at FROM run_log"):
        days.add((at or "")[:10])
        nid = node_of.get(pid)
        if not nid:
            fx = fixes.get(pid) or {}
            nid = pattern_of.setdefault(pid, fx.get("pattern"))
        if not nid:
            continue
        runs[nid][0 if (total and passed < total) else 1] += 1
    weak = []
    for nid, (bad, good) in runs.items():
        if bad + good < 2:
            continue
        nd = nodes.get(nid)
        weak.append({"id": nid, "title": nd["title"] if nd else nid.replace("-", " "),
                     "failed": bad, "passed": good, "rate": round(bad / (bad + good), 2)})
    weak.sort(key=lambda w: (-w["rate"], -w["failed"]))
    mistakes = collections.Counter(progress.mistakes().values())
    mistakes.pop("none", None)

    # streak: consecutive days with a run, ending today or yesterday
    streak, d = 0, time.time()
    if time.strftime("%Y-%m-%d", time.localtime(d)) not in days:
        d -= 86400
    while time.strftime("%Y-%m-%d", time.localtime(d)) in days:
        streak += 1
        d -= 86400

    by_node = []
    for n in R.get("nodes", []):
        lad = [it["id"] for it in n["ladder"]]
        by_node.append({"id": n["id"], "title": n["title"], "total": len(lad),
                        "solved": sum(1 for p in lad if p in solved)})

    # 1b. the most-asked questions you have not solved yet, one per question
    #     (merge intervals at five companies is one item), repaired ones first
    import priority as prio_mod
    solved_titles = {prio_mod.norm_title(_title(bank, p)[0]) for p in solved}
    seen_t, top = set(), []
    ranked = sorted(bank.all_ids(), key=lambda p: -bank.priority(p)[0])
    for want_fixed in (True, False):
        for pid in ranked[:600]:
            if len(top) >= 8:
                break
            if pid in solved or (fixes.get(pid) is not None) != want_fixed:
                continue
            t, diff, co = _title(bank, pid)
            k = prio_mod.norm_title(t)
            if k in seen_t or k in solved_titles:
                continue
            seen_t.add(k)
            sc, why = bank.priority(pid)
            top.append({"id": pid, "title": t, "difficulty": diff, "company": co,
                        "priority": sc, "why": why, "tried": pid in tried})

    recent = []
    for r in progress.recent_solves(30):
        t, diff, co = _title(bank, r["id"])
        recent.append(dict(r, title=t, difficulty=diff, company=co))

    return {
        "recent": recent,
        "top": top,
        "plan": plan, "planWeek": week, "planDone": done_in_plan, "planTotal": len(khatt),
        "weeks": weeks,
        "read": read, "reviews": due,
        "weak": weak[:5],
        "mistakes": [{"kind": k, "label": MISTAKE_NAMES.get(k, k), "count": c}
                     for k, c in mistakes.most_common()],
        "streak": streak, "activeDays": len(days - {""}),
        "solved": len(solved), "topics": by_node,
    }


# --------------------------------------------------------------------------
# pattern drills: read a statement, name the technique
# --------------------------------------------------------------------------
def drill(bank, exclude: list | None = None) -> dict:
    idx = topics.index()
    titles = {t["slug"]: t["title"] for t in idx.get("topics", [])}
    pool = []
    for name in os.listdir(fixes.DIR):
        if not name.endswith(".json") or name == "khatt.json":
            continue
        pid = name[:-5]
        fx = fixes.get(pid) or {}
        if fx.get("pattern") in titles and fx.get("why"):
            pool.append((pid, fx))
    if not pool:
        return {"error": "no drill problems yet"}
    skip = set(exclude or [])
    choices = [p for p in pool if p[0] not in skip] or pool
    pid, fx = random.choice(choices)
    d = bank.detail(pid) or {}
    statement = _text(fx.get("statement") or d.get("problemStatement") or "")
    if len(statement) > 1400:
        statement = statement[:1400].rsplit(" ", 1)[0] + " …"
    right = fx["pattern"]
    # distractors: patterns that also appear in drills, so none is obviously fake
    seen = sorted({f.get("pattern") for _, f in pool if f.get("pattern") not in (None, right)})
    wrong = random.sample(seen, min(3, len(seen)))
    opts = [right] + wrong
    random.shuffle(opts)
    return {"id": pid, "statement": statement, "difficulty": (d.get("difficulty") or "").lower(),
            "options": [{"slug": s, "title": titles.get(s, s)} for s in opts],
            "answer": right, "answerTitle": titles.get(right, right), "why": fx.get("why"),
            "pool": len(pool)}


# --------------------------------------------------------------------------
# mock OA: two problems, one sitting, like the real thing
# --------------------------------------------------------------------------
def mock(bank, progress, company: str = "Amazon") -> dict:
    verified = solutions.verified_ids()
    solved = set(progress.ids_with(status="solved"))
    easyish, hard = [], []
    for pid in verified:
        d = bank.detail(pid)
        if not d or d.get("practiceFormat") == "tabular":
            continue
        if company and d.get("company") != company:
            continue
        if "OA" not in (d.get("problemTypes") or []):
            continue
        if pid in solved:
            continue
        (hard if (d.get("difficulty") or "").lower() == "hard" else easyish).append(pid)
    if len(easyish) + len(hard) < 2:
        return {"error": "not enough unsolved %s OA problems with a verified reference" % company}
    random.shuffle(easyish)
    random.shuffle(hard)
    pick = (easyish[:1] + (hard[:1] or easyish[1:2])) if easyish else hard[:2]
    out = []
    for pid in pick:
        t, diff, co = _title(bank, pid)
        out.append({"id": pid, "title": t, "difficulty": diff})
    return {"problems": out, "minutes": 90, "company": company}
