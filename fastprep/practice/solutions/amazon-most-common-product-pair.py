# Count each unordered pair of distinct products once per transaction; pick max count, ties by the smallest sorted pair.
from collections import Counter
from itertools import combinations
from typing import List


def mostCommonProductPair(transactions: List[List[str]]) -> List[str]:
    cnt = Counter()
    for t in transactions:
        for pair in combinations(sorted(set(t)), 2):
            cnt[pair] += 1
    if not cnt:
        return []
    return list(min(cnt, key=lambda p: (-cnt[p], p)))
