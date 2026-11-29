# Lloyd's algorithm with exact rational centroids (Fraction) so distance ties are decided exactly.
from typing import List, Optional, Any
from fractions import Fraction


def clusterPoints(points: List[List[int]], k: int) -> List[int]:
    cents = [[Fraction(v) for v in p] for p in points[:k]]
    assign = None
    for _ in range(10000):
        new = []
        for p in points:
            best, bi = None, 0
            for ci, c in enumerate(cents):
                d = sum((pv - cv) * (pv - cv) for pv, cv in zip(p, c))
                if best is None or d < best:
                    best, bi = d, ci
            new.append(bi)
        if new == assign:
            break
        assign = new
        dim = len(points[0])
        sums = [[0] * dim for _ in range(k)]
        cnt = [0] * k
        for p, ci in zip(points, assign):
            cnt[ci] += 1
            s = sums[ci]
            for j in range(dim):
                s[j] += p[j]
        for ci in range(k):
            if cnt[ci]:
                cents[ci] = [Fraction(s, cnt[ci]) for s in sums[ci]]
    return assign
