# With prefix sums P, score(i,j) = (nums[i] + P[i+1]) + (nums[j] - P[j]).
# Sweep j and keep the best left term over i < j. O(n) time, O(1) space.
from typing import List, Optional, Any


def solve(nums: List[int]) -> int:
    best_left = None
    best = None
    prefix = 0  # P[j] = sum(nums[0..j-1])
    for j, x in enumerate(nums):
        if best_left is not None:
            cand = best_left + x - prefix
            if best is None or cand > best:
                best = cand
        left = x + prefix + x  # nums[j] + P[j+1]
        if best_left is None or left > best_left:
            best_left = left
        prefix += x
    return best if best is not None else 0
