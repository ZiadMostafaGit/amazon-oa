# Fix r = number running: arr <= n-r must run, arr > r must wait, the rest are free; add C(free, r - forced_run) over all r.
from bisect import bisect_left, bisect_right
from math import comb
from typing import List


def countValidConfigurations(arr: List[int]) -> int:
    n = len(arr)
    a = sorted(arr)
    total = 0
    for r in range(n + 1):
        w = n - r                          # waiting count
        must_run = bisect_right(a, w)       # arr[i] <= w cannot wait
        must_wait = n - bisect_right(a, r)  # arr[i] > r cannot run
        if must_run + must_wait > n:
            continue
        # a robot in both groups (r < arr[i] <= w) makes r impossible
        if w > r and bisect_right(a, w) - bisect_right(a, r) > 0:
            continue
        free = n - must_run - must_wait
        k = r - must_run
        if 0 <= k <= free:
            total += comb(free, k)
    return total
