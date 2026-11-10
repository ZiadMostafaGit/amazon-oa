# Sum health per type (all positive, so take whole types), then keep the m largest type totals.
from typing import List, Optional, Any
from collections import defaultdict
import heapq


def findMaxHealthSum(health: List[int], serverType: List[int], m: int) -> int:
    tot = defaultdict(int)
    for h, t in zip(health, serverType):
        tot[t] += h
    return sum(heapq.nlargest(m, tot.values()))
