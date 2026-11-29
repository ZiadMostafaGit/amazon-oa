# Sweep over sorted starts and ends (half-open intervals: an end at t frees a room for a start at t).
from typing import List, Optional, Any


def minMeetingRooms(intervals: List[List[int]]) -> int:
    starts = sorted(s for s, _ in intervals)
    ends = sorted(e for _, e in intervals)
    rooms = best = j = 0
    for s in starts:
        while ends[j] <= s:
            j += 1
            rooms -= 1
        rooms += 1
        if rooms > best:
            best = rooms
    return best
