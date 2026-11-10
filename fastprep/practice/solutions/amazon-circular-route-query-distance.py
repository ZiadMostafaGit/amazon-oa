# Prefix sums around the circle: clockwise distance is a prefix difference, the other way is total minus it.
from typing import List


def minCircularQueryDistance(distances: List[int], queries: List[List[int]]) -> int:
    pre = [0]
    for d in distances:
        pre.append(pre[-1] + d)
    total = pre[-1]
    ans = 0
    for a, b in queries:
        if a > b:
            a, b = b, a
        cw = pre[b] - pre[a]
        ans += min(cw, total - cw)
    return ans
