# Count each unordered pair of distinct SKUs once per order in a hash map; pick max count, then the smallest (first, second).
from collections import Counter
from itertools import combinations
from typing import List


def findFrequentBundlePair(orders: List[str]) -> List[str]:
    cnt = Counter()
    for order in orders:
        skus = sorted(set(order.split()))
        for pair in combinations(skus, 2):
            cnt[pair] += 1
    if not cnt:
        return []
    best = min(cnt, key=lambda p: (-cnt[p], p))
    return list(best)
