# DP over capability masks (restricted to the required bits): ways[m] = number of
# partial builds whose required-bit coverage is m. O(rows * choices * 2^bits).
from typing import List, Optional, Any


def countTerrainBuilds(componentMasks: List[List[int]], requiredMask: int) -> int:
    ways = {0: 1}
    for row in componentMasks:
        nxt = {}
        for m, c in ways.items():
            for part in row:
                k = m | (part & requiredMask)
                nxt[k] = nxt.get(k, 0) + c
        ways = nxt
    return ways.get(requiredMask, 0)
