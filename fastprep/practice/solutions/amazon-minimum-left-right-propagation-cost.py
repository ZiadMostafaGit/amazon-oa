# Keep one maximal run of equal values and propagate it outward: cost (n - runLength) * value, minimised over runs.
from typing import List, Optional, Any


def solve(values: List[int]) -> int:
    n = len(values)
    best = None
    i = 0
    while i < n:
        j = i
        while j + 1 < n and values[j + 1] == values[i]:
            j += 1
        cost = (n - (j - i + 1)) * values[i]
        if best is None or cost < best:
            best = cost
        i = j + 1
    return best or 0
