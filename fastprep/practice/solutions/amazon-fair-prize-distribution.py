# Greedy from lowest score up: give each score group the smallest prize value with enough copies above the previous one.
from typing import List, Optional, Any
from collections import Counter


def findFairDistribution(points: List[int], values: List[int]) -> List[int]:
    need = Counter(points)
    have = Counter(values)
    vals = sorted(have)
    assign = {}
    j = 0
    for score in sorted(need):
        while j < len(vals) and have[vals[j]] < need[score]:
            j += 1
        if j == len(vals):
            return [-1]
        assign[score] = vals[j]
        j += 1
    return [assign[p] for p in points]
