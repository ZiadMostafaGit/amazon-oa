# Sum the clockwise arc between the two stops; the other way round is total minus that arc.
from typing import List, Optional, Any


def shortestBusRouteDistance(distance: List[int], start: int, destination: int) -> int:
    a, b = min(start, destination), max(start, destination)
    arc = sum(distance[a:b])
    return min(arc, sum(distance) - arc)


solve = shortestBusRouteDistance
