# BFS over a bidirectional weighted graph (each rate plus its reciprocal), exact
# arithmetic with Fraction, then round half-up to two decimals.
from collections import deque
from fractions import Fraction
from typing import List, Optional, Any


def findConversionRate(rates: List[List[str]], query: List[str]) -> str:
    graph = {}
    for src, dst, val in rates:
        r = Fraction(val)
        graph.setdefault(src, []).append((dst, r))
        graph.setdefault(dst, [])
        if r != 0:
            graph[dst].append((src, 1 / r))
    start, end = query[0], query[1]
    amount = Fraction(query[2]) if len(query) > 2 else Fraction(1)
    rate = None
    if start == end:
        rate = Fraction(1)
    else:
        seen = {start}
        dq = deque([(start, Fraction(1))])
        while dq and rate is None:
            node, acc = dq.popleft()
            for nxt, w in graph.get(node, []):
                if nxt in seen:
                    continue
                if nxt == end:
                    rate = acc * w
                    break
                seen.add(nxt)
                dq.append((nxt, acc * w))
    if rate is None:
        return "-1.00"
    v = rate * amount
    cents = (abs(v) * 100 + Fraction(1, 2)).__floor__()
    sign = "-" if v < 0 and cents else ""
    return "%s%d.%02d" % (sign, cents // 100, cents % 100)
