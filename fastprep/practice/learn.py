"""The Learn path: the topics contests use, in one order, each with a 2-minute card.

topics/learn/ORDER.json holds the order (three levels, every topic after the ones
it needs) and the rare names that are only named. One card per topic sits beside
it; tools/cards.py checks them all. How well you know a topic is kept with the
rest of the study space, as extra.know: 1 the idea, 2 can code it, 3 used it in a
contest."""

from __future__ import annotations

import functools
import json
import os

DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "topics", "learn")


@functools.lru_cache(maxsize=1)
def order() -> dict:
    with open(os.path.join(DIR, "ORDER.json"), encoding="utf-8") as f:
        return json.load(f)


@functools.lru_cache(maxsize=1)
def slugs() -> frozenset:
    return frozenset(t["slug"] for lv in order()["levels"] for t in lv["topics"])


@functools.lru_cache(maxsize=None)
def card(slug: str) -> dict | None:
    """What the page shows. The proof is for the checker, not for the reader."""
    if slug not in slugs():
        return None
    try:
        with open(os.path.join(DIR, slug + ".json"), encoding="utf-8") as f:
            c = json.load(f)
    except OSError:
        return None
    c.pop("proof", None)
    return c


def listing(topics_mod, progress=None) -> dict:
    study = progress.topics_all() if progress else {}
    bank = topics_mod.index()["bySlug"]
    levels, n = [], 0
    for lv in order()["levels"]:
        out = []
        for t in lv["topics"]:
            n += 1
            know = ((study.get(t["slug"]) or {}).get("extra") or {}).get("know") or 0
            out.append({**t, "n": n, "know": know if know in (1, 2, 3) else 0, "card": card(t["slug"]),
                        "lesson": topics_mod.has_article(t["slug"]),
                        "problems": (bank.get(t["slug"]) or {}).get("count", 0)})
        levels.append({"name": lv["name"], "why": lv["why"], "topics": out})
    return {"levels": levels, "rare": order()["rare"], "count": n}
