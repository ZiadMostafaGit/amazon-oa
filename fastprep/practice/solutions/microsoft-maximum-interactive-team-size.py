# For each employee, overlapping = n - (#ends strictly before its start) - (#starts strictly after its end); binary search on sorted arrays.
from bisect import bisect_left, bisect_right
from typing import List, Optional, Any


def getMaximumTeamSize(startTime: List[int], endTime: List[int]) -> int:
    n = len(startTime)
    starts = sorted(startTime)
    ends = sorted(endTime)
    best = 0
    for s, e in zip(startTime, endTime):
        before = bisect_left(ends, s)          # end < s
        after = n - bisect_right(starts, e)    # start > e
        best = max(best, n - before - after)
    return best
