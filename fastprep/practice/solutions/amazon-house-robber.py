# DP over houses: best(i) = max(best(i-1), best(i-2) + nums[i]), kept in two variables.
from typing import List, Optional, Any


def solve(nums: List[int]) -> int:
    take, skip = 0, 0  # best ending with house i robbed / not robbed
    for x in nums:
        take, skip = skip + x, max(take, skip)
    return max(take, skip)
