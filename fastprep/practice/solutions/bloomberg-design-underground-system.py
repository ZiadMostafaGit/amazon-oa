# Two hash maps: active check-ins by passenger, and (total, count) per (start, end) route.
from typing import List, Optional, Any


def undergroundSystem(operations: List[List[str]]) -> List[float]:
    active = {}
    routes = {}
    out = []
    for op in operations:
        kind = op[0]
        if kind == "checkIn":
            active[op[1]] = (op[2], int(op[3]))
        elif kind == "checkOut":
            start, t0 = active.pop(op[1])
            key = (start, op[2])
            tot, cnt = routes.get(key, (0, 0))
            routes[key] = (tot + int(op[3]) - t0, cnt + 1)
        elif kind == "getAverageTime":
            tot, cnt = routes[(op[1], op[2])]
            out.append(tot / cnt)
    return out
