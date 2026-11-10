# Single pass: extend the current run while the value repeats, reset on change, track the maximum.
from typing import List, Optional, Any


def solve(nums: List[int]) -> int:
    best = cur = 0
    for i, v in enumerate(nums):
        cur = cur + 1 if i > 0 and v == nums[i - 1] else 1
        if cur > best:
            best = cur
    return best
