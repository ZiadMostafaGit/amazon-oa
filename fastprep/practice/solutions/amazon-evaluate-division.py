# Weighted union-find: weight[v] = v / root(v); a query a/b is weight[a] / weight[b] when they share a root.
from typing import List, Optional, Any


def solve(equations: List[List[str]], values: List[float], queries: List[List[str]]) -> List[float]:
    parent = {}
    weight = {}  # weight[v] = v / parent[v] (after find: v / root)

    def find(v):
        path = []
        while parent[v] != v:
            path.append(v)
            v = parent[v]
        root = v
        # compress: walk back from closest-to-root, accumulating ratios to the root
        acc = 1.0
        for u in reversed(path):
            acc *= weight[u]
            weight[u] = acc
            parent[u] = root
        return root

    for (a, b), val in zip(equations, values):
        for v in (a, b):
            if v not in parent:
                parent[v] = v
                weight[v] = 1.0
        ra, rb = find(a), find(b)
        if ra != rb:
            # a = weight[a]*ra, b = weight[b]*rb, a/b = val  =>  ra/rb = val*weight[b]/weight[a]
            parent[ra] = rb
            weight[ra] = val * weight[b] / weight[a]

    out = []
    for a, b in queries:
        if a not in parent or b not in parent:
            out.append(-1.0)
            continue
        ra, rb = find(a), find(b)
        out.append(weight[a] / weight[b] if ra == rb else -1.0)
    return out
