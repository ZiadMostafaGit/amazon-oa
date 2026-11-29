# Per-customer min-heap of gift cards keyed by (expiry, card_id); refund cards never expire.
# Charges drain cards in heap order, surcharge the credit-card remainder by zip range (bisect),
# refunds go to the card first, the rest becomes a REFUND_<charge_id> gift card.
import heapq
from bisect import bisect_right
from fractions import Fraction
from typing import List

INF = float("inf")


def processEvents(events: List[str], surchargeRates: List[str]) -> List[str]:
    ranges = []
    for spec in surchargeRates:
        spec = spec.strip()
        if not spec:
            continue
        span, rate = spec.split(":")
        lo, hi = span.split("-")
        ranges.append((int(lo), int(hi), Fraction(rate.strip())))
    ranges.sort()
    starts = [r[0] for r in ranges]

    def rate_for(zip_code: str) -> Fraction:
        z = int(zip_code)
        i = bisect_right(starts, z) - 1
        if i >= 0 and ranges[i][0] <= z <= ranges[i][1]:
            return ranges[i][2]
        return Fraction(0)

    heaps = {}     # customer -> heap of (expiry, card_id)
    balance = {}   # card_id -> remaining cents
    charges = {}   # charge_id -> (customer, credit-card total incl. surcharge)
    out = []
    for line in events:
        f = [x.strip() for x in line.split(",")]
        t = int(f[0])
        kind = f[1]
        if kind == "ADD_GIFTCARD":
            cust, card, amount = f[2], f[3], int(f[4])
            exp = int(f[5]) if len(f) > 5 and f[5] != "" else INF
            balance[card] = balance.get(card, 0) + amount
            heapq.heappush(heaps.setdefault(cust, []), (exp, card))
            out.append("")
        elif kind == "CHARGE":
            cid, cust, amount, zip_code = f[2], f[3], int(f[4]), f[5]
            heap = heaps.get(cust, [])
            remaining = amount
            used = {}
            while remaining > 0 and heap:
                exp, card = heap[0]
                if t >= exp or balance[card] == 0:
                    heapq.heappop(heap)  # expired (permanently voided) or empty
                    continue
                take = min(balance[card], remaining)
                balance[card] -= take
                remaining -= take
                used[card] = used.get(card, 0) + take
                if balance[card] == 0:
                    heapq.heappop(heap)
            cc = remaining
            if cc > 0:
                total = cc + cc * rate_for(zip_code)
                cc = int(total) if total.denominator == 1 else int(total + Fraction(1, 2))
            charges[cid] = (cust, cc)
            parts = [str(cc)] + ["%s:%d" % (c, used[c]) for c in sorted(used) if used[c] > 0]
            out.append(",".join(parts))
        elif kind == "REFUND":
            cid, amount = f[2], int(f[3])
            cust, cc = charges[cid]
            cc_ref = min(amount, cc)
            gc_ref = amount - cc_ref
            if gc_ref > 0:
                card = "REFUND_" + cid
                balance[card] = balance.get(card, 0) + gc_ref
                heapq.heappush(heaps.setdefault(cust, []), (INF, card))
            out.append("%d,%d" % (cc_ref, gc_ref))
        else:
            out.append("")
    return out
