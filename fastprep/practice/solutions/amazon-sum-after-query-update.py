# Value -> count map: each query moves the whole bucket of old values to new and adjusts the running sum in O(1).
from typing import List, Optional, Any
from collections import Counter


def getSumAfterQueries(data: List[int], queries: List[List[int]]) -> List[int]:
    cnt = Counter(data)
    total = sum(data)
    out = []
    for old, new in queries:
        c = cnt.get(old, 0)
        if c and old != new:
            del cnt[old]
            cnt[new] += c
            total += (new - old) * c
        out.append(total)
    return out
