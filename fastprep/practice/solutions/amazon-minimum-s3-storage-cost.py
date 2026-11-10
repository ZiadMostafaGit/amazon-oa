# Divide and conquer on the halving tree; segments of 2^18+ files always split, so chains collapse to flatCost per level.
from typing import List, Optional, Any
from bisect import bisect_left
import sys

MOD = 1_000_000_007
T = 17  # at level > T (size >= 2^18) splitting always beats storing whole


def minStorageCost(n: int, encCost: int, flatCost: int, sensitiveFiles: List[int]) -> int:
    files = sorted(set(f - 1 for f in sensitiveFiles))
    sys.setrecursionlimit(max(10000, 4 * len(files) + 1000))

    def small(lo, hi, start, j):
        # exact optimal cost of the segment [start, start + 2^j) whose files are files[lo:hi]
        x = hi - lo
        if x == 0:
            return flatCost
        whole = (1 << j) * x * encCost
        if j == 0:
            return whole
        mid = start + (1 << (j - 1))
        m = bisect_left(files, mid, lo, hi)
        return min(whole, small(lo, m, start, j - 1) + small(m, hi, mid, j - 1))

    def big(lo, hi, start, j):
        if hi == lo:
            return flatCost
        if j <= T:
            return small(lo, hi, start, j)
        # skip levels where every file sits in one half: each such level adds one empty half (flatCost)
        a, b = files[lo] - start, files[hi - 1] - start
        top = (a ^ b).bit_length()  # files span both halves at level `top`
        newj = max(top, T)
        extra = 0
        if newj < j:
            extra = (j - newj) * flatCost
            start += (a >> newj) << newj
            j = newj
        if j <= T:
            return extra + small(lo, hi, start, j)
        mid = start + (1 << (j - 1))
        m = bisect_left(files, mid, lo, hi)
        return extra + big(lo, m, start, j - 1) + big(m, hi, mid, j - 1)

    return big(0, len(files), 0, n) % MOD
