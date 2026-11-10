# Sort capacities; the best warehouse to select is the smallest one >= need or the largest one below it (binary search).
from typing import List, Optional, Any
from bisect import bisect_left


def useMinimumTokens(warehouse: List[int], catalog: List[List[int]]) -> List[int]:
    w = sorted(warehouse)
    total = sum(w)
    n = len(w)
    out = []
    for need, backup in catalog:
        i = bisect_left(w, need)
        best = None
        for j in (i - 1, i):
            if 0 <= j < n:
                c = max(0, need - w[j]) + max(0, backup - (total - w[j]))
                if best is None or c < best:
                    best = c
        out.append(best)
    return out
