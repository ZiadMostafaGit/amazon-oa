# Sort by robot time descending; humans take a prefix (the slowest-for-robots orders), robots the rest: try every split.
from typing import List, Optional, Any


def minimumFulfillmentTime(humanTime: List[int], robotTime: List[int]) -> int:
    order = sorted(range(len(robotTime)), key=lambda i: -robotTime[i])
    n = len(order)
    best = robotTime[order[0]] if n else 0      # humans take nothing
    human = 0
    for j in range(n):
        human += humanTime[order[j]]
        robot = robotTime[order[j + 1]] if j + 1 < n else 0
        best = min(best, max(human, robot))
    return best


solve = minimumFulfillmentTime
