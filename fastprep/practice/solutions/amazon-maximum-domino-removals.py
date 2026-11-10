# Binary search on the number of removals k; check each k with an O(n log n) LIS of the survivors.
from typing import List, Optional, Any
from bisect import bisect_left


def maximumDominoRemovals(tiles: List[int], removalOrder: List[int], minOrder: int) -> int:
    n = len(tiles)
    when = [n] * n  # step at which each index is removed
    for step, idx in enumerate(removalOrder):
        when[idx] = step

    def lis_ok(k):
        tails = []
        for i in range(n):
            if when[i] < k:
                continue
            v = tiles[i]
            j = bisect_left(tails, v)
            if j == len(tails):
                tails.append(v)
            else:
                tails[j] = v
        return len(tails) >= minOrder

    if not lis_ok(0):
        return 0
    lo, hi = 0, len(removalOrder)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if lis_ok(mid):
            lo = mid
        else:
            hi = mid - 1
    return lo
