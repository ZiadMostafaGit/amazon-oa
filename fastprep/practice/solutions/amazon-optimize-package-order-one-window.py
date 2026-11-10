# n <= 200: try every window, sort it, and keep the lexicographically smallest full array.
from typing import List, Optional, Any


def optimizePackageOrder(packages: List[int], k: int) -> List[int]:
    n = len(packages)
    best = None
    for i in range(n - k + 1):
        cand = packages[:i] + sorted(packages[i:i + k]) + packages[i + k:]
        if best is None or cand < best:
            best = cand
    return best if best is not None else list(packages)


solve = optimizePackageOrder
