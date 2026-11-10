# Sort and merge overlapping intervals, then take the smallest gap between consecutive merged intervals.
from typing import List, Optional, Any


def optimalIntervalDifference(intervals: List[List[int]]) -> int:
    merged = []
    for s, e in sorted(intervals):
        if merged and s <= merged[-1][1]:
            if e > merged[-1][1]:
                merged[-1][1] = e
        else:
            merged.append([s, e])
    if len(merged) < 2:
        return 0
    return min(merged[i][0] - merged[i - 1][1] for i in range(1, len(merged)))
