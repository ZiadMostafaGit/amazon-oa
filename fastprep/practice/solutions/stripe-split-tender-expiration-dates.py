# Per-customer min-heap of gift cards keyed by (valid_before, card_id). On a charge at T,
# discard expired cards (T >= valid_before) and drain the rest in heap order.
# O(E log E) overall: every card is pushed and popped at most once.
import heapq
from typing import List, Optional, Any

INF = float("inf")


def processEvents(events: List[str]) -> List[str]:
    heaps = {}     # customer -> heap of (valid_before, card_id)
    balance = {}   # card_id -> remaining cents
    out = []
    for line in events:
        f = line.split(",")
        t = int(f[0])
        kind = f[1]
        if kind == "ADD_GIFTCARD":
            cust, card, amt = f[2], f[3], int(f[4])
            vb = f[5].strip() if len(f) > 5 else ""
            vb = int(vb) if vb else INF
            balance[card] = balance.get(card, 0) + amt
            heapq.heappush(heaps.setdefault(cust, []), (vb, card))
            out.append("")
        elif kind == "CHARGE":
            cust, amt = f[3], int(f[4])
            h = heaps.get(cust, [])
            used = {}
            while amt > 0 and h:
                vb, card = h[0]
                if t >= vb or balance[card] == 0:
                    heapq.heappop(h)
                    balance[card] = 0
                    continue
                take = min(amt, balance[card])
                balance[card] -= take
                amt -= take
                used[card] = used.get(card, 0) + take
                if balance[card] == 0:
                    heapq.heappop(h)
            parts = [str(amt)] + ["%s:%d" % (c, used[c]) for c in sorted(used)]
            out.append(",".join(parts))
        else:
            out.append("")
    return out
