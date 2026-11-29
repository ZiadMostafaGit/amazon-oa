# Monotonic decreasing stack of indices, scanned left to right.
# Let L be the nearest taller person to the left of i. Everyone strictly between
# L and i is shorter than heights[i], so i sees all i - L - 1 of them. At or left
# of L, i sees exactly the chain L, prevGreater(L), prevGreater(prevGreater(L)), ...
# (each is taller than everything between it and i), and that chain is precisely
# the stack after popping the people shorter than heights[i].
from typing import List, Optional, Any


def countVisibleToLeft(heights: List[int]) -> List[int]:
    stack = []
    ans = []
    for i, h in enumerate(heights):
        while stack and heights[stack[-1]] < h:
            stack.pop()
        left = stack[-1] if stack else -1
        ans.append(i - left - 1 + len(stack))
        stack.append(i)
    return ans
