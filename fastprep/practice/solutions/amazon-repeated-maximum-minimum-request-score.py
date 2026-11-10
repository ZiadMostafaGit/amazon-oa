# Max-heap for the maximum; the minimum only changes when a decremented maximum drops below it.
import heapq
from typing import List


def maximumMinimumRequestScore(values: List[int], requests: int) -> int:
    heap = [-v for v in values]
    heapq.heapify(heap)
    lo = min(values)
    score = 0
    for _ in range(requests):
        mx = -heap[0]
        score += mx + lo
        heapq.heapreplace(heap, -(mx - 1))
        lo = min(lo, mx - 1)
    return score
