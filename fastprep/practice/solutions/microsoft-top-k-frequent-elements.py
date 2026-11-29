# Frequency map (dict keeps first-occurrence order), then buckets indexed by frequency; read high to low. O(n).
from typing import List, Optional, Any
from collections import Counter


def topKFrequentElements(nums: List[int], k: int) -> List[int]:
    freq = Counter(nums)  # insertion order == first occurrence order
    buckets = [[] for _ in range(len(nums) + 1)]
    for value, f in freq.items():
        buckets[f].append(value)
    out = []
    for f in range(len(nums), 0, -1):
        for value in buckets[f]:
            out.append(value)
            if len(out) == k:
                return out
    return out
