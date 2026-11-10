# DP over kept subsequence with state (last operation type, current run length <= k); take extends or starts a run, skip keeps state.
from typing import List


def traderTrades(tasks: str, rewards: List[int], k: int) -> int:
    NEG = float('-inf')
    dp = {}    # char -> list, dp[c][l] = best total ending in a run of exactly l copies of c (1..k)
    best = {}  # char -> max(dp[c])
    if k <= 0:
        return 0
    for x, r in zip(tasks, rewards):
        start = 0  # empty prefix
        for c, b in best.items():
            if c != x and b > start:
                start = b
        row = dp.get(x)
        if row is None:
            row = [NEG] * (k + 1)
            dp[x] = row
        new = row[:]
        for l in range(k, 1, -1):
            if row[l - 1] != NEG and row[l - 1] + r > new[l]:
                new[l] = row[l - 1] + r
        if start + r > new[1]:
            new[1] = start + r
        dp[x] = new
        best[x] = max(new[1:])
    return int(max([0] + list(best.values())))
