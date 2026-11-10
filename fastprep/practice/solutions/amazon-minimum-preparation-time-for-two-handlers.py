# DP keyed by the other handler's last type (one handler always holds the previous job); a lazy global offset makes each step O(1).
from typing import List


def minPreparationTime(workList: List[int], longPrepTime: List[int], shortPrepTime: List[int]) -> int:
    dp = {0: 0}      # other handler's last type -> cost - offset ; 0 = idle
    offset = 0
    gmin = 0         # min over dp values (without offset)
    prev = 0
    for t in workList:
        L, S = longPrepTime[t - 1], shortPrepTime[t - 1]
        c1 = S if prev == t else L
        # option 2: give job to the other handler; new other = prev
        cand = min(gmin + offset + L, (dp[t] + offset + S) if t in dp else float('inf'))
        # option 1: same handler as prev job; everything shifts by c1
        offset += c1
        old = dp.get(prev)
        val = cand - offset
        if old is None or val < old:
            dp[prev] = val
        gmin = min(gmin, val)
        prev = t
    return gmin + offset
