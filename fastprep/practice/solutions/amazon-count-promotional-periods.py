# Monotonic decreasing stack counts pairs that "see" each other over smaller values; drop the n-1 adjacent pairs.
from typing import List


def countPromotionalPeriods(orders: List[int]) -> int:
    stack = []
    pairs = 0
    for x in orders:
        while stack and stack[-1] < x:
            stack.pop()
            pairs += 1
        if stack:
            pairs += 1
        stack.append(x)
    return pairs - (len(orders) - 1)
