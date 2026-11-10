# Binary search on the answer m: feasible iff increments needed to lift low elements <= decrements the high ones can spare.
from typing import List, Optional, Any


def findOptimalLevel(stockArr: List[int], incVal: int, decVal: int) -> int:
    def ok(m):
        need = cap = 0
        for a in stockArr:
            if a < m:
                need += (m - a + incVal - 1) // incVal
            else:
                cap += (a - m) // decVal
        return need <= cap

    lo, hi = min(stockArr), max(stockArr)
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if ok(mid):
            lo = mid
        else:
            hi = mid - 1
    return lo
