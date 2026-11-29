# Sort by width asc, height desc; then the answer is the LIS of heights (patience sorting).
from typing import List, Optional, Any
from bisect import bisect_left


def solve(envelopes: List[List[int]]) -> int:
    tails = []
    for _, h in sorted(envelopes, key=lambda e: (e[0], -e[1])):
        k = bisect_left(tails, h)
        if k == len(tails):
            tails.append(h)
        else:
            tails[k] = h
    return len(tails)
