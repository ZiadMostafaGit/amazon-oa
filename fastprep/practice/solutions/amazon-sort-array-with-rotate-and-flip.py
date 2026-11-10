# Every reachable array is rot(values, r) or its reverse: BFS over the 2n states (offset r, flipped?), where a rotate moves r by +1 unflipped and -1 flipped.
from typing import List, Optional, Any
from collections import deque


def minSortOperations(values: List[int]) -> int:
    n = len(values)
    if n <= 1:
        return 0

    def rot_ok(r, inc):
        for k in range(n - 1):
            a, b = values[(r + k) % n], values[(r + k + 1) % n]
            if (a >= b) if inc else (a <= b):
                return False
        return True

    targets = set()
    lo = values.index(min(values))
    if rot_ok(lo, True):
        targets.add((lo, 0))            # rot(values, lo) is increasing
    hi = values.index(max(values))
    if rot_ok(hi, False):
        targets.add((hi, 1))            # reverse(rot(values, hi)) is increasing
    if not targets:
        return -1
    dist = {(0, 0): 0}
    q = deque([(0, 0)])
    while q:
        s = q.popleft()
        if s in targets:
            return dist[s]
        r, f = s
        for t in (((r + 1) % n, 0) if f == 0 else ((r - 1) % n, 1), (r, 1 - f)):
            if t not in dist:
                dist[t] = dist[s] + 1
                q.append(t)
    return -1


solve = minSortOperations
