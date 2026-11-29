# Best value using exactly 1, 2, 3 chosen digits of each prefix (order kept). O(n).
from typing import List, Optional, Any


def solve(digits: List[int]) -> int:
    b1 = b2 = b3 = -1
    for d in digits:
        if b2 >= 0:
            b3 = max(b3, b2 * 10 + d)
        if b1 >= 0:
            b2 = max(b2, b1 * 10 + d)
        b1 = max(b1, d)
    return max(b1, b2, b3, 0)
