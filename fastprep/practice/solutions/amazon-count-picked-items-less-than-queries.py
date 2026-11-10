# Difference array gives each item's pick count; sort values with counts, prefix-sum, and binary search each query.
from typing import List, Optional, Any
from bisect import bisect_left


def countPickedItemsLessThan(items: List[int], startIndex: List[int], endIndex: List[int], query: List[int]) -> List[int]:
    n = len(items)
    diff = [0] * (n + 1)
    for s, e in zip(startIndex, endIndex):
        diff[s] += 1
        diff[e + 1] -= 1
    cnt = {}
    run = 0
    for i in range(n):
        run += diff[i]
        if run:
            cnt[items[i]] = cnt.get(items[i], 0) + run
    vals = sorted(cnt)
    pref = [0]
    for v in vals:
        pref.append(pref[-1] + cnt[v])
    return [pref[bisect_left(vals, q)] for q in query]
