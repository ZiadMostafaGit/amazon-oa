# Mark every ancestor of p (including p), then walk up from q until a marked node.
from typing import List, Optional, Any


def solve(parent: List[int], p: int, q: int) -> int:
    seen = set()
    u = p
    while u != -1:
        seen.add(u)
        u = parent[u]
    u = q
    while u not in seen:
        u = parent[u]
    return u
