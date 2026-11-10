# Each run of strict rises (or falls), ignoring flat days, needs run+1 distinct hubs; hubs 1..(longest run + 1) always suffice.
from typing import List, Optional, Any


def getMinimumNumberOfUniqueDistributionCenters(n: int, dailyTrend: List[int]) -> int:
    best = run = 0
    direction = 0
    for i in range(1, len(dailyTrend)):
        d = dailyTrend[i] - dailyTrend[i - 1]
        if d == 0:
            continue
        sign = 1 if d > 0 else -1
        run = run + 1 if sign == direction else 1
        direction = sign
        best = max(best, run)
    return best + 1 if dailyTrend else 0
