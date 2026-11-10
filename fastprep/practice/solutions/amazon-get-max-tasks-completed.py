# Greedy two pointers: pair the longest optional task that still fits with the shortest remaining mandatory task.
from typing import List, Optional, Any


def computeMaxScheduledTasks(maxDailyHours: int, mandatoryTasks: List[int], optionalTasks: List[int]) -> int:
    m = sorted(mandatoryTasks)
    o = sorted(optionalTasks)
    i, j, count = 0, len(o) - 1, 0
    while i < len(m) and j >= 0:
        if m[i] + o[j] <= maxDailyHours:
            count += 1
            i += 1
        j -= 1
    return count
