# Sweep line over inclusive intervals: at equal times process starts before ends.
from typing import List, Optional, Any


def solve(intervals: List[List[int]]) -> int:
    events = []
    for s, e in intervals:
        events.append((s, 0))  # start first at a tie
        events.append((e, 1))
    events.sort()
    cur = best = 0
    for _, kind in events:
        if kind == 0:
            cur += 1
            if cur > best:
                best = cur
        else:
            cur -= 1
    return best
