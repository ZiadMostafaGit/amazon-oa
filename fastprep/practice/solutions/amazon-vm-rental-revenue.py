# Level the tallest stocks in bulk: a group of g types at the top drains one full level per g requests, summed with arithmetic series.
from typing import List


def calculateVmRentalRevenue(vmStock: List[int], customerRequests: int) -> int:
    a = sorted((x for x in vmStock if x > 0), reverse=True)
    n = len(a)
    if n == 0:
        return 0
    r = min(customerRequests, sum(a))
    total = 0
    g = 1
    h = a[0]

    def level_sum(x, cnt):
        # revenue of the first cnt requests at max level x with g types in the group
        if cnt == 0:
            return 0
        if g < n:
            return cnt * (x + a[-1])
        low = x - 1 if x > 1 else x
        return (x + x) + (cnt - 1) * (x + low)

    while r > 0 and h > 0:
        while g < n and a[g] == h:
            g += 1
        nxt = a[g] if g < n else 0
        f = min(h - nxt, r // g)
        reached = f == h - nxt
        if f:
            hi_x, lo_x = h, h - f + 1
            if g < n:
                total += g * ((hi_x + lo_x) * f // 2 + f * a[-1])
            else:
                # level x > 1 earns 2g*x - (g-1); level x == 1 earns 2g
                if lo_x == 1:
                    total += 2 * g
                    lo_x = 2
                k = hi_x - lo_x + 1
                if k > 0:
                    total += 2 * g * (hi_x + lo_x) * k // 2 - (g - 1) * k
            h -= f
            r -= f * g
        if r and not reached:
            total += level_sum(h, r)
            r = 0
    return total
