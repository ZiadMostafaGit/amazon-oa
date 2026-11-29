# Binary search on the answer k: the k smallest values go in valleys, the k+1
# largest (sorted) as peaks around them, P0 V0 P1 V1 ... V(k-1) Pk; each valley
# must be strictly below both peaks. Leftover values go after Pk.
from typing import List, Optional, Any


def getMaximumTasks(taskDifficulty: List[int]) -> int:
    a = sorted(taskDifficulty)
    n = len(a)

    def ok(k):
        if k == 0:
            return True
        if 2 * k + 1 > n:
            return False
        peaks = a[n - k - 1:]
        for i in range(k):
            if not (a[i] < peaks[i] and a[i] < peaks[i + 1]):
                return False
        return True

    lo, hi = 0, (n - 1) // 2
    while lo < hi:
        mid = (lo + hi + 1) // 2
        if ok(mid):
            lo = mid
        else:
            hi = mid - 1
    return lo
