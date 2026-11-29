# Prefix sums of weights; each ticket t maps to the first index whose prefix sum exceeds t.
from bisect import bisect_right
from itertools import accumulate
from typing import List, Optional, Any


def solve(weights: List[int], draws: List[int]) -> List[int]:
    pre = list(accumulate(weights))
    return [bisect_right(pre, t) for t in draws]
