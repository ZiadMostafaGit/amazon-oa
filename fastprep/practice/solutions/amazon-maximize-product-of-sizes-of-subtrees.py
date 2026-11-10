# Tree knapsack DP: dp[v][s] = best product of finished parts below v when v's open part has size s.
from typing import List, Optional, Any
import sys


def maximizeProductOfSubtreeSizes(w: int, edges: List[List[int]]) -> int:
    if w <= 1:
        return 1
    ids = {}
    for u, v in edges:
        for x in (u, v):
            if x not in ids:
                ids[x] = len(ids)
    n = max(w, len(ids))
    adj = [[] for _ in range(n)]
    for u, v in edges:
        a, b = ids[u], ids[v]
        adj[a].append(b)
        adj[b].append(a)
    # iterative DFS order from node 0
    parent = [-1] * n
    order = []
    seen = [False] * n
    stack = [0]
    seen[0] = True
    while stack:
        v = stack.pop()
        order.append(v)
        for u in adj[v]:
            if not seen[u]:
                seen[u] = True
                parent[u] = v
                stack.append(u)
    dp = [None] * n
    for v in reversed(order):
        cur = [0, 1]  # cur[s]: open component of size s
        for u in adj[v]:
            if u == parent[v]:
                continue
            child = dp[u]
            cut = max(child[t] * t for t in range(1, len(child)))  # close the child's part
            nxt = [0] * (len(cur) + len(child) - 1)
            for s in range(1, len(cur)):
                a = cur[s]
                if not a:
                    continue
                if a * cut > nxt[s]:
                    nxt[s] = a * cut
                for t in range(1, len(child)):
                    val = a * child[t]
                    if val > nxt[s + t]:
                        nxt[s + t] = val
            cur = nxt
            dp[u] = None
        dp[v] = cur
    root = dp[0]
    # at least one edge must be cut, so the root's part cannot be the whole tree
    return max(root[s] * s for s in range(1, len(root) - 1))
