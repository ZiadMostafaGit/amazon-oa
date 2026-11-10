# Each operation clears exactly one distinct positive value, so the answer is the number of distinct positives.
from typing import List, Optional, Any


def minimumOperations(nums: List[int]) -> int:
    return len({x for x in nums if x > 0})
