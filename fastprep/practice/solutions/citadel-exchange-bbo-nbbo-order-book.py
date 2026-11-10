# Per-exchange price->qty maps with lazy-deletion heaps (per exchange and market-wide) for best bid/ask under ADD/SET.
import heapq
from typing import List


def orderBookQuotes(operations: List[str]) -> List[str]:
    book = {"BID": {}, "ASK": {}}      # side -> exchange -> {price: qty}
    local = {"BID": {}, "ASK": {}}     # side -> exchange -> heap of keys
    glob = {"BID": [], "ASK": []}      # heap of (key, exchange, price)

    def key(side, price):
        return -price if side == "BID" else price

    def qty(side, ex, price):
        return book[side].get(ex, {}).get(price, 0)

    def best_local(side, ex):
        h = local[side].get(ex)
        while h:
            p = h[0] if side == "ASK" else -h[0]
            if qty(side, ex, p) > 0:
                return p
            heapq.heappop(h)
        return None

    def best_global(side):
        h = glob[side]
        while h:
            _, ex, p = h[0]
            if qty(side, ex, p) > 0:
                return ex, p
            heapq.heappop(h)
        return None

    out = []
    for op in operations:
        parts = op.split()
        cmd = parts[0]
        if cmd in ("ADD", "SET"):
            ex, side, price, q = parts[1], parts[2], int(parts[3]), int(parts[4])
            levels = book[side].setdefault(ex, {})
            old = levels.get(price, 0)
            new = old + q if cmd == "ADD" else q
            if new > 0:
                levels[price] = new
                if old == 0:
                    heapq.heappush(local[side].setdefault(ex, []), key(side, price))
                    heapq.heappush(glob[side], (key(side, price), ex, price))
            else:
                levels.pop(price, None)
        elif cmd == "BBO":
            ex = parts[1]
            res = []
            for side in ("BID", "ASK"):
                p = best_local(side, ex)
                res.append("NA" if p is None else "%d@%d" % (p, qty(side, ex, p)))
            out.append(",".join(res))
        else:
            res = []
            for side in ("BID", "ASK"):
                b = best_global(side)
                res.append("NA" if b is None else "%s:%d@%d" % (b[0], b[1], qty(side, b[0], b[1])))
            out.append(",".join(res))
    return out
