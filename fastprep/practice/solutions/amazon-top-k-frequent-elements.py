# Count with a hash map, then bucket by frequency (highest first, smaller value first on ties).
from typing import List, Optional, Any
from collections import Counter


def solve(nums: List[int], k: int) -> List[int]:
    cnt = Counter(nums)
    buckets = [[] for _ in range(len(nums) + 1)]
    for v, c in cnt.items():
        buckets[c].append(v)
    out = []
    for c in range(len(nums), 0, -1):
        for v in sorted(buckets[c]):
            if len(out) == k:
                return out
            out.append(v)
    return out
