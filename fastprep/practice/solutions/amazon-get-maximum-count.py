# For each value v != k, Kadane over its occurrences: +1 per v turned into k, -1 per original k inside the subarray.
from typing import List, Optional, Any
from collections import defaultdict


def getMaximumCount(arr: List[int], k: int) -> int:
    n = len(arr)
    pk = [0] * (n + 1)  # pk[i] = number of k's in arr[:i]
    pos = defaultdict(list)
    for i, v in enumerate(arr):
        pk[i + 1] = pk[i] + (v == k)
        if v != k:
            pos[v].append(i)
    total = pk[n]
    gain = 0
    for v, ps in pos.items():
        cur = 0
        prev = None
        for p in ps:
            if prev is None:
                cur = 1
            else:
                cur = max(1, cur + 1 - (pk[p] - pk[prev]))
            prev = p
            if cur > gain:
                gain = cur
    return total + gain
