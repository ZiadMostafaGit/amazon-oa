# Weighted interval scheduling: sort by end, dp[i] = max(skip, cost + dp[last interval ending strictly before start]).
from typing import List
from bisect import bisect_left


def maxSumNonOverlappingIntervals(starts: List[int], durations: List[int], costs: List[int]) -> int:
    iv = sorted((s + d, s, c) for s, d, c in zip(starts, durations, costs))
    ends = [e for e, _, _ in iv]
    dp = [0] * (len(iv) + 1)  # dp[i] = best using the first i intervals by end
    for i, (e, s, c) in enumerate(iv):
        j = bisect_left(ends, s)  # intervals with end < s (closed intervals: touching overlaps)
        dp[i + 1] = max(dp[i], dp[j] + c)
    return dp[-1]
