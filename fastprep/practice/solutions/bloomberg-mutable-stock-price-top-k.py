# Lazy-deletion max-heap of (-price, symbol, version); a query pops until k live entries, then pushes them back.
import heapq
from typing import List, Optional, Any


def trackTopStocks(operations: List[List[str]]) -> List[List[str]]:
    version = {}
    price = {}
    heap = []
    out = []
    for op in operations:
        if op[0] == "update":
            sym, p = op[1], int(op[2])
            v = version.get(sym, 0) + 1
            version[sym] = v
            price[sym] = p
            heapq.heappush(heap, (-p, sym, v))
        else:
            k = int(op[1])
            live = []
            while heap and len(live) < k:
                entry = heapq.heappop(heap)
                if version[entry[1]] == entry[2]:
                    live.append(entry)  # stale entries are simply dropped
            out.append([e[1] for e in live])
            for e in live:
                heapq.heappush(heap, e)
    return out
