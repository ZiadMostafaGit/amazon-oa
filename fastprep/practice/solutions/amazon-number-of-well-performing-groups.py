# Exactly k = atMost(k) - atMost(k-1), each counted by a sliding window with monotonic max/min deques.
from typing import List
from collections import deque


def _at_most(a, k):
    if k < 0:
        return 0
    mx, mn = deque(), deque()
    left = 0
    total = 0
    for r, x in enumerate(a):
        while mx and a[mx[-1]] <= x:
            mx.pop()
        mx.append(r)
        while mn and a[mn[-1]] >= x:
            mn.pop()
        mn.append(r)
        while a[mx[0]] - a[mn[0]] > k:
            left += 1
            if mx[0] < left:
                mx.popleft()
            if mn[0] < left:
                mn.popleft()
        total += r - left + 1
    return total


def numberOfWellPerformingGroups(load: List[int], k: int) -> int:
    return _at_most(load, k) - _at_most(load, k - 1)
