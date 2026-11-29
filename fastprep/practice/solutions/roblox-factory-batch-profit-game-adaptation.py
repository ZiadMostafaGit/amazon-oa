# Unbounded knapsack: weight = cost, value = revenue - cost (only profitable types matter).
from typing import List, Optional, Any


def maxFactoryProfit(costs: List[int], revenues: List[int], budget: int) -> int:
    items = [(c, r - c) for c, r in zip(costs, revenues) if r > c]
    dp = [0] * (budget + 1)
    for b in range(1, budget + 1):
        best = dp[b - 1]
        for c, p in items:
            if c <= b and dp[b - c] + p > best:
                best = dp[b - c] + p
        dp[b] = best
    return dp[budget]
