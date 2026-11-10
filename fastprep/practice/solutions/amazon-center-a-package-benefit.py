# Linked pairs: A takes the larger A-benefit; independents: sort by A+B desc (index asc) and A takes every other one starting first.
from typing import List, Optional, Any


def maximizeCenterABenefit(benefitA: List[int], benefitB: List[int], linkedPairs: List[List[int]]) -> int:
    n = len(benefitA)
    linked = [False] * n
    total = 0
    for x, y in linkedPairs:
        linked[x] = linked[y] = True
        total += max(benefitA[x], benefitA[y])
    free = [i for i in range(n) if not linked[i]]
    free.sort(key=lambda i: (-(benefitA[i] + benefitB[i]), i))
    for i in free[::2]:
        total += benefitA[i]
    return total


solve = maximizeCenterABenefit
