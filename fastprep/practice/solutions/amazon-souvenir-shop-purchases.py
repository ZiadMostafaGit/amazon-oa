# Round r costs r * sum(cost): binary-search the number of full rounds, then walk the prefix of the next round.
from typing import List


def countPurchasedItems(cost: List[int], m: int) -> int:
    n = len(cost)
    s = sum(cost)
    lo, hi = 0, 1
    while s * hi * (hi + 1) // 2 <= m:
        hi *= 2
    while lo < hi:  # largest R with s*R*(R+1)/2 <= m
        mid = (lo + hi + 1) // 2
        if s * mid * (mid + 1) // 2 <= m:
            lo = mid
        else:
            hi = mid - 1
    R = lo
    m -= s * R * (R + 1) // 2
    bought = R * n
    mult = R + 1
    for c in cost:
        if c * mult > m:
            break
        m -= c * mult
        bought += 1
    return bought
