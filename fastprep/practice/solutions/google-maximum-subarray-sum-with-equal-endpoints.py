# Prefix sums with a per-value earliest minimum earlier prefix; track (max score, smallest i, smallest j).
from typing import List, Optional, Any


def solve(nums: List[int]) -> List[int]:
    best = None
    ans = [0, 0]
    prefix = 0
    min_prefix = {}  # value -> (min prefix before index i, earliest such i)
    for j, v in enumerate(nums):
        cur = min_prefix.get(v)
        if cur is None or prefix < cur[0]:
            cur = (prefix, j)
            min_prefix[v] = cur
        prefix += v
        cand = prefix - cur[0]
        i = cur[1]
        if best is None or cand > best or (cand == best and i < ans[0]):
            best = cand
            ans = [i, j]
    return ans


maximumEqualEndpointSum = solve
