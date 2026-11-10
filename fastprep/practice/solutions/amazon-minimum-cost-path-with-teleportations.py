# Layered DP over teleports used: each layer = free jump to any cell of value <= source (suffix-min by value), then right/down relaxation.
from typing import List, Optional, Any


def solve(grid: List[List[int]], k: int) -> int:
    m, n = len(grid), len(grid[0])
    INF = float('inf')
    vals = sorted({v for row in grid for v in row})
    idx = {v: i for i, v in enumerate(vals)}

    def walk(dp):
        for i in range(m):
            for j in range(n):
                g = grid[i][j]
                if i > 0 and dp[i - 1][j] + g < dp[i][j]:
                    dp[i][j] = dp[i - 1][j] + g
                if j > 0 and dp[i][j - 1] + g < dp[i][j]:
                    dp[i][j] = dp[i][j - 1] + g
        return dp

    dp = [[INF] * n for _ in range(m)]
    dp[0][0] = 0
    walk(dp)
    for _ in range(k):
        best = [INF] * (len(vals) + 1)       # best[x] = min dp over cells with value index x
        for i in range(m):
            for j in range(n):
                x = idx[grid[i][j]]
                if dp[i][j] < best[x]:
                    best[x] = dp[i][j]
        for x in range(len(vals) - 1, -1, -1):  # suffix min: cells with value >= vals[x]
            if best[x + 1] < best[x]:
                best[x] = best[x + 1]
        new = [[min(dp[i][j], best[idx[grid[i][j]]]) for j in range(n)] for i in range(m)]
        walk(new)
        if new == dp:
            break
        dp = new
    return dp[m - 1][n - 1]
