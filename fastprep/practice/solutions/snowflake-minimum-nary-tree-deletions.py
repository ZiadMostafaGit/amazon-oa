# Post-order subtree heights (BFS order reversed); delete exactly the non-root nodes whose subtree height is at least k.
from typing import List, Optional, Any


def minimumDepthDeletions(parent: List[int], k: int) -> List[int]:
    n = len(parent) + 1
    children = [[] for _ in range(n + 1)]
    for i, p in enumerate(parent):
        children[p].append(i + 2)

    order = [1]
    for node in order:
        order.extend(children[node])

    height = [1] * (n + 1)
    for node in reversed(order):
        for c in children[node]:
            if height[c] + 1 > height[node]:
                height[node] = height[c] + 1

    return [v for v in range(2, n + 1) if height[v] >= k]
