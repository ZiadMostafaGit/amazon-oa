# Binary search on even indices: before the single element, pairs start at even
# indices (nums[2m] == nums[2m+1]); from the single element on, that breaks.
from typing import List, Optional, Any


def solve(nums: List[int]) -> int:
    lo, hi = 0, len(nums) // 2  # search over pair index m; answer is nums[2*lo]
    while lo < hi:
        mid = (lo + hi) // 2
        if nums[2 * mid] == nums[2 * mid + 1]:
            lo = mid + 1
        else:
            hi = mid
    return nums[2 * lo]
