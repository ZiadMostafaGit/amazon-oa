# Per-customer min-heap of gift cards keyed by (valid_before, card_id): expired
# cards surface at the top and are discarded; the rest drain in priority order.
# Zip ranges are sorted for a binary-search lookup; surcharge uses exact Fractions.
import bisect
import heapq
from fractions import Fraction
from typing import List, Optional, Any


def processEvents(events: List[str], surchargeRates: List[str]) -> List[str]:
    ranges = []
    for r in surchargeRates:
        span, rate = r.split(":")
        lo, hi = span.split("-")
        ranges.append((int(lo), int(hi), Fraction(rate)))
    ranges.sort()
    starts = [r[0] for r in ranges]

    def rate_for(zip_code):
        z = int(zip_code)
        k = bisect.bisect_right(starts, z) - 1
        if k >= 0 and ranges[k][0] <= z <= ranges[k][1]:
            return ranges[k][2]
        return Fraction(0)

    cards = {}  # customer -> heap of [valid_before, card_id, balance]
    out = []
    for line in events:
        f = line.split(",")
        t = int(f[0])
        if f[1] == "ADD_GIFTCARD":
            cust, card, amount, vb = f[2], f[3], int(f[4]), int(f[5])
            heapq.heappush(cards.setdefault(cust, []), [vb, card, amount])
            out.append("")
        elif f[1] == "CHARGE":
            cust, amount, zip_code = f[3], int(f[4]), f[5]
            heap = cards.get(cust, [])
            used = {}
            while amount > 0 and heap:
                top = heap[0]
                if t >= top[0] or top[2] == 0:
                    heapq.heappop(heap)
                    continue
                take = min(amount, top[2])
                top[2] -= take
                amount -= take
                used[top[1]] = used.get(top[1], 0) + take
                if top[2] == 0:
                    heapq.heappop(heap)
            cc = amount + amount * rate_for(zip_code)
            cc = int(cc)  # the statement guarantees a whole number
            parts = [str(cc)] + ["%s:%d" % (c, used[c]) for c in sorted(used) if used[c] > 0]
            out.append(",".join(parts))
        else:
            out.append("")
    return out
