# Sliding window log: a deque of allowed timestamps; evict those older than x - t + 1.
from collections import deque
from typing import List, Optional, Any


def rateLimitRequests(n: int, t: int, timestamps: List[int]) -> List[bool]:
    window = deque()
    out = []
    for x in timestamps:
        while window and window[0] < x - t + 1:
            window.popleft()
        if len(window) < n:
            window.append(x)
            out.append(True)
        else:
            out.append(False)
    return out
