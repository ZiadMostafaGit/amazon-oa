# Sort; the best n-k elements are a contiguous sorted window, so slide a monotonic deque max over adjacent gaps.
from typing import List
from collections import deque


def findMinMaxDifference(arr: List[int], k: int) -> int:
    a = sorted(arr)
    m = len(a) - k
    if m <= 1:
        return 0
    gaps = [a[i + 1] - a[i] for i in range(len(a) - 1)]
    w = m - 1  # each window of m elements spans w gaps
    dq = deque()
    best = None
    for i, g in enumerate(gaps):
        while dq and gaps[dq[-1]] <= g:
            dq.pop()
        dq.append(i)
        if dq[0] <= i - w:
            dq.popleft()
        if i >= w - 1:
            cur = gaps[dq[0]]
            if best is None or cur < best:
                best = cur
    return best
