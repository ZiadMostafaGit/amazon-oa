# Greedy bit-by-bit from the top: keep a bit if the k cheapest "raise x to the smallest superset-of-target value" costs fit the budget.
from typing import List, Optional, Any
import heapq


def _cost(x: int, t: int) -> int:
    if x & t == t:
        return 0
    h = (t & ~x).bit_length() - 1          # highest bit target needs but x lacks
    mask = (1 << (h + 1)) - 1
    return ((x & ~mask) | (t & mask)) - x


def solve(nums: List[int], k: int, budget: int) -> int:
    if k <= 0 or k > len(nums):
        return 0
    top = (max(nums) + budget).bit_length()
    ans = 0
    for b in range(top, -1, -1):
        t = ans | (1 << b)
        costs = heapq.nsmallest(k, (_cost(x, t) for x in nums))
        if sum(costs) <= budget:
            ans = t
    return ans
