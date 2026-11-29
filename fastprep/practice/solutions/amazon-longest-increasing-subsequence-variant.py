# Patience sorting: tails[k] is the smallest tail of an increasing subsequence of length k+1.
from bisect import bisect_left
from typing import List


def solve(nums: List[int]) -> int:
    tails: List[int] = []
    for x in nums:
        i = bisect_left(tails, x)  # bisect_left keeps the subsequence strictly increasing
        if i == len(tails):
            tails.append(x)
        else:
            tails[i] = x
    return len(tails)
