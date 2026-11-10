# Only how many bags go left matters: try every split k, paying the forced same-side streak penalty.
from typing import List, Optional, Any


def minimumEnergyCost(weights: List[int], X: int, Y: int, El: int, Er: int) -> int:
    n = len(weights)
    total = sum(weights)
    best = None
    pre = 0
    for k in range(n + 1):
        if k:
            pre += weights[k - 1]
        r = n - k
        cost = X * pre + Y * (total - pre)
        if k > r + 1:
            cost += (k - r - 1) * El
        elif r > k + 1:
            cost += (r - k - 1) * Er
        if best is None or cost < best:
            best = cost
    return best
