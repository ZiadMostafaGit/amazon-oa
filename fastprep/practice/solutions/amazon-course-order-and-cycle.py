# Approach: min-heap Kahn order filtered to courses reachable from changed ones; else sorted iterative DFS returns the first back-edge cycle.
import heapq
from typing import List


def analyzeCourses(numCourses: int, prerequisites: List[List[int]], changedCourses: List[int]) -> List[List[int]]:
    n = numCourses
    adj = [[] for _ in range(n)]
    indeg = [0] * n
    for c, p in prerequisites:
        adj[p].append(c)
        indeg[c] += 1
    for a in adj:
        a.sort()
    deg = indeg[:]
    heap = [c for c in range(n) if deg[c] == 0]
    heapq.heapify(heap)
    order = []
    while heap:
        u = heapq.heappop(heap)
        order.append(u)
        for v in adj[u]:
            deg[v] -= 1
            if deg[v] == 0:
                heapq.heappush(heap, v)
    if len(order) == n:
        aff = [False] * n
        stack = []
        for c in changedCourses:
            if not aff[c]:
                aff[c] = True
                stack.append(c)
        while stack:
            u = stack.pop()
            for v in adj[u]:
                if not aff[v]:
                    aff[v] = True
                    stack.append(v)
        return [[u for u in order if aff[u]], []]
    color = [0] * n
    for s in range(n):
        if color[s]:
            continue
        path = [s]
        pos = {s: 0}
        it = [0]
        color[s] = 1
        while path:
            u = path[-1]
            if it[-1] < len(adj[u]):
                v = adj[u][it[-1]]
                it[-1] += 1
                if color[v] == 1:
                    return [[], path[pos[v]:]]
                if color[v] == 0:
                    color[v] = 1
                    pos[v] = len(path)
                    path.append(v)
                    it.append(0)
            else:
                color[u] = 2
                del pos[u]
                path.pop()
                it.pop()
    return [[], []]
