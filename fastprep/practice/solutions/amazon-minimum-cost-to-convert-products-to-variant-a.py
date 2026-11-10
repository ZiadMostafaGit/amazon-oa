# Clear the window with the fewest 1s first (s + s-1 + ... + 1), then every other 1 sits next to cleared space and costs 1.
from typing import List


def minCostToConvertAllToVariantA(product: List[int], k: int) -> int:
    total = sum(product)
    cur = sum(product[:k])
    best = cur
    for i in range(k, len(product)):
        cur += product[i] - product[i - k]
        best = min(best, cur)
    return total + best * (best - 1) // 2
