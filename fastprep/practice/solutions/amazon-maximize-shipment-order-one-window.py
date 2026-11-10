# Sorting only ever lowers the first changed slot, so pick the window whose first change is latest (earliest window on ties); next-smaller + sparse table.
from typing import List, Optional, Any


def solve(shipmentOrder: List[int], windowSize: int) -> List[int]:
    a = list(shipmentOrder)
    n, k = len(a), windowSize
    if n == 0 or k <= 1 or k > n:
        return a
    # nse[q] = index of next smaller element to the right (n if none)
    nse = [n] * n
    st = []
    for q in range(n):
        while st and a[st[-1]] > a[q]:
            nse[st.pop()] = q
        st.append(q)
    # sparse table of range-min over nse
    table = [nse]
    j = 1
    while (1 << j) <= n:
        prev = table[-1]
        h = 1 << (j - 1)
        table.append([min(prev[x], prev[x + h]) for x in range(n - (1 << j) + 1)])
        j += 1

    def rmin(l, r):  # inclusive
        t = (r - l + 1).bit_length() - 1
        return min(table[t][l], table[t][r - (1 << t) + 1])

    best_p, best_i = -1, -1
    for i in range(n - k + 1):
        e = i + k - 1
        if rmin(i, e) > e:          # window already sorted: array unchanged, which is optimal
            return a
        lo, hi = i, e                # first q in [i, e] with nse[q] <= e
        while lo < hi:
            mid = (lo + hi) // 2
            if rmin(i, mid) <= e:
                hi = mid
            else:
                lo = mid + 1
        if lo > best_p:
            best_p, best_i = lo, i
    i = best_i
    a[i:i + k] = sorted(a[i:i + k])
    return a
