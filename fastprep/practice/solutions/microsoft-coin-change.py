# Unbounded knapsack, minimising coin count: best[a] = 1 + min(best[a - c]).
from typing import List, Optional, Any


def coinChange(coins: List[int], amount: int) -> int:
    INF = amount + 1
    usable = sorted({c for c in coins if c <= amount})
    best = [0] + [INF] * amount
    for a in range(1, amount + 1):
        b = INF
        for c in usable:
            if c > a:
                break
            v = best[a - c] + 1
            if v < b:
                b = v
        best[a] = b
    return best[amount] if best[amount] <= amount else -1
