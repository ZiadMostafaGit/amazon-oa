# Monotonic stack: subarrays ending at j are balanced iff they reach back to the previous strictly greater element p, giving p+1 of them.
from typing import List


def findMaxBalancedCombinations(arr: List[int]) -> int:
    stack = []  # indices with strictly decreasing values
    total = 0
    for j, x in enumerate(arr):
        while stack and arr[stack[-1]] <= x:
            stack.pop()
        p = stack[-1] if stack else -1
        total += p + 1
        stack.append(j)
    return total
