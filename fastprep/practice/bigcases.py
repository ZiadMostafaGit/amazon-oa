"""Large hidden tests for Submit: is the solution fast enough, not just right?

The visible examples are tiny, so an O(n^2) answer passes them and then times
out in a real OA. Here a problem's own example is scaled up - a 5-element
array becomes 50,000 elements drawn from the same values, a string keeps its
alphabet, a grid is tiled - keeping what the example shows about its shape
(sorted, distinct, a permutation, a count that matches a length). The
verified reference is run on it for the expected answer and its own time.

Scaling cannot know every rule a statement imposes, so a large test where
your answer differs from the reference is reported, but only a timeout fails
Submit on its own. A correct, fast solution is never failed by a bad guess.
"""

from __future__ import annotations

import json
import random
import re

import parsing

_POW = re.compile(r"10\s*(?:\^|<sup>|\*\*)\s*(\d+)")


def target_size(detail: dict) -> int:
    """How big to make n, from the constraints. 0 means: not worth testing."""
    text = " ".join(str(detail.get(k) or "") for k in ("constraints", "problemStatement"))
    pows = [int(p) for p in _POW.findall(text)]
    nums = [int(x.replace(",", "")) for x in re.findall(r"\b\d{1,3}(?:,\d{3})+\b|\b\d{3,7}\b", text)]
    if pows:
        top = max(p for p in pows if p <= 9) if any(p <= 9 for p in pows) else 5
        if min(pows) >= 5 or top >= 5:
            return 50_000
        if top == 4:
            return 10_000
        if top == 3:
            return 1_000
        return 0
    if nums:
        m = max(nums)
        if m >= 100_000:
            return 50_000
        if m >= 10_000:
            return 10_000
        if m >= 1000:
            return 1_000
    return 0                     # tiny or unknown bounds: brute force is the intended answer


def _is_sorted(v):
    return all(v[i] <= v[i + 1] for i in range(len(v) - 1))


def _scale_list(v, n, rng, t):
    el = parsing.element_type(t) or ""
    if not v:
        return v
    if all(isinstance(x, bool) for x in v):
        return [rng.choice(v) for _ in range(n)]
    if all(isinstance(x, int) for x in v):
        lo, hi = min(v), max(v)
        if sorted(v) == list(range(1, len(v) + 1)):               # a permutation of 1..n
            p = list(range(1, n + 1)); rng.shuffle(p); return p
        if sorted(v) == list(range(len(v))):                      # of 0..n-1
            p = list(range(n)); rng.shuffle(p); return p
        if len(set(v)) == len(v) and len(v) > 1:                   # distinct: widen the range
            span = max(hi - lo, 1) * n // max(len(v), 1) + n
            out = rng.sample(range(lo, lo + span), n)
        else:
            span_hi = hi if hi > lo else lo + 10
            out = [rng.randint(lo, span_hi) for _ in range(n)]
        return sorted(out) if _is_sorted(v) and len(v) > 1 else out
    if all(isinstance(x, (int, float)) and not isinstance(x, bool) for x in v):
        lo, hi = min(v), max(v)
        out = [round(rng.uniform(lo, hi if hi > lo else lo + 10), 2) for _ in range(n)]
        return sorted(out) if _is_sorted(v) and len(v) > 1 else out
    if all(isinstance(x, list) for x in v):
        widths = {len(r) for r in v}
        if len(widths) == 1 and len(v) > 1 and next(iter(widths)) > 2 and len(v) == next(iter(widths)) or \
                (len(widths) == 1 and len(v) > 2 and next(iter(widths)) > 2):
            # a grid: tile it to about n cells
            side = max(2, int(n ** 0.5) // 2)
            h, w = len(v), len(v[0])
            return [[v[i % h][j % w] for j in range(side)] for i in range(side)]
        rows = [rng.choice(v) for _ in range(n)]              # records / pairs: resample rows
        return [list(r) for r in rows]
    if all(isinstance(x, str) for x in v):
        return [rng.choice(v) for _ in range(n)]
    return None


def _scale_str(s, n, rng):
    if not s or len(s) > 2000:
        return None
    alphabet = sorted(set(s))
    if any(not (c.isalnum()) for c in alphabet) and len(alphabet) > 4:
        return None              # looks structured (an expression, a path): leave it
    return "".join(rng.choice(alphabet) for _ in range(n))


def scale_case(inputs: list, n: int, seed: int = 7) -> list | None:
    """One example's inputs -> the same inputs, n-sized. None if it can't be done."""
    rng = random.Random(seed)
    vals = [parsing.parse_value(i["rawValue"], i["type"]) for i in inputs]
    if any(isinstance(v, (parsing.TreeNode, parsing.ListNode)) for v in vals):
        return None
    lens = {len(v) for v in vals if isinstance(v, (list, str))}
    if not lens or max(lens) == 0:
        return None
    old_n = max(lens)
    out, grew = [], False
    for item, v in zip(inputs, vals):
        t = item["type"]
        nv = v
        if isinstance(v, list) and len(v) >= 2:
            nv = _scale_list(v, n, rng, t)
            if nv is None:
                return None
            grew = True
        elif isinstance(v, str) and parsing.base_type(t) in parsing.STR_TYPES and len(v) >= 2 \
                and parsing.element_type(t) is None:
            nv = _scale_str(v, n, rng)
            if nv is None:
                return None
            grew = True
        elif isinstance(v, int) and not isinstance(v, bool):
            if v in lens and v == old_n:
                nv = n                                        # "n" itself
            elif 0 < v < old_n:
                nv = max(1, v * n // old_n)                   # a k that scales with n
        out.append({"name": item["name"], "type": t,
                    "rawValue": json.dumps(parsing.to_jsonable(nv, t))})
    if not grew:
        return None
    # n equal to the length of a list that grew: keep them consistent
    return out


def build(detail: dict, cases: list) -> list:
    """Two large inputs scaled from the visible examples (or none)."""
    n = target_size(detail)
    if not n or not cases:
        return []
    out = []
    for k, c in enumerate(cases[:4]):
        try:
            big = scale_case(c["inputs"], n, seed=11 + k)
        except Exception:
            big = None
        if big:
            out.append(big)
        if len(out) == 2:
            break
    return out
