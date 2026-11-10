# Sweep sizes upward with a max-heap of costs: each value keeps the most expensive waiting item, the rest pay one more unit.
from typing import List, Optional, Any
import heapq


def minimalCostToIncreasePackageSize(size: List[int], cost: List[int]) -> int:
    items = sorted(zip(size, cost))
    n = len(items)
    heap = []
    waiting = 0  # sum of costs of items still in the heap
    total = 0
    i = 0
    cur = 0
    while i < n or heap:
        if not heap:
            cur = items[i][0]
        while i < n and items[i][0] == cur:
            heapq.heappush(heap, -items[i][1])
            waiting += items[i][1]
            i += 1
        waiting += heapq.heappop(heap)  # the costliest item stays at cur
        total += waiting  # everyone else moves up one unit
        cur += 1
    return total
