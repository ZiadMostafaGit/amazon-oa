# Interval DP (Strange Printer in reverse): dp[i][j] = dp[i+1][j]+1, or merge s[i] with an equal s[k] by clearing s[i+1..k-1] first.
from functools import lru_cache


def minimumOperationsToRemove(s: str) -> int:
    # collapse runs of equal characters; they are always deleted together
    t = []
    for ch in s:
        if not t or t[-1] != ch:
            t.append(ch)
    n = len(t)
    if n == 0:
        return 0
    dp = [[0] * n for _ in range(n)]
    for i in range(n - 1, -1, -1):
        dp[i][i] = 1
        for j in range(i + 1, n):
            best = dp[i + 1][j] + 1
            for k in range(i + 1, j + 1):
                if t[k] == t[i]:
                    left = dp[i + 1][k - 1] if k - 1 >= i + 1 else 0
                    cand = left + dp[k][j]
                    if cand < best:
                        best = cand
            dp[i][j] = best
    return dp[0][n - 1]
