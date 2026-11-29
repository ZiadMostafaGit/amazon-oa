# Exchange argument: sort by (newYork - sanFrancisco); the ceil(n/2) smallest differences go to New York.
from typing import List, Optional, Any


def minimumTravelCost(costs: List[List[int]]) -> int:
    n = len(costs)
    ny = (n + 1) // 2
    order = sorted(costs, key=lambda c: c[0] - c[1])
    return sum(c[0] for c in order[:ny]) + sum(c[1] for c in order[ny:])
