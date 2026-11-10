# Binary search on the bay count; simulate in-order dispatch with a min-heap of bay free times.
from typing import List, Optional, Any
import heapq


def getMinimumDockBays(truckCargoSize: List[int], maxTurnaroundTime: int) -> int:
    def finish(d):
        bays = [0] * d
        end = 0
        for t in truckCargoSize:
            f = heapq.heappop(bays) + t
            if f > end:
                end = f
            heapq.heappush(bays, f)
        return end

    lo, hi = 1, len(truckCargoSize)
    while lo < hi:
        mid = (lo + hi) // 2
        if finish(mid) <= maxTurnaroundTime:
            hi = mid
        else:
            lo = mid + 1
    return lo
