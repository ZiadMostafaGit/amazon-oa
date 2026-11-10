# Try every smallest group size s <= min frequency: each count f splits into ceil(f/(s+1)) groups if that many groups can hold >= s each.
from collections import Counter
from typing import List


def findMinimumGroups(security: List[int]) -> int:
    freqs = list(Counter(security).values())
    best = None
    for s in range(1, min(freqs) + 1):
        total = 0
        for f in freqs:
            g = -(-f // (s + 1))
            if g * s > f:
                break
            total += g
        else:
            if best is None or total < best:
                best = total
    return best
