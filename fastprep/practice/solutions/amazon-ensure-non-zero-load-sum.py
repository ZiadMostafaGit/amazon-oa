# Greedy prefix-sum set: when a prefix sum repeats, a zero-sum segment just closed; insert a separator before this element and restart.
from typing import List


def minInsertionsToEnsureNonZeroLoadSum(queueMessages: List[int]) -> int:
    seen = {0}
    pref = 0
    count = 0
    for x in queueMessages:
        pref += x
        if pref in seen:
            count += 1
            seen = {0}
            pref = x
        seen.add(pref)
    return count
