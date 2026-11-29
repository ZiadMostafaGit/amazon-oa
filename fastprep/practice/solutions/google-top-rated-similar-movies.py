# BFS over the directed similarity graph from start, then keep the k best (rating desc, id asc) with a heap.
import heapq
from collections import deque
from typing import List


def solve(ratings: List[int], similar: List[List[int]], start: int, k: int) -> List[int]:
    n = len(ratings)
    if k <= 0 or not (0 <= start < n):
        return []
    seen = [False] * n
    seen[start] = True
    q = deque([start])
    found: List[int] = []
    while q:
        u = q.popleft()
        for v in similar[u]:
            if 0 <= v < n and not seen[v]:
                seen[v] = True
                found.append(v)
                q.append(v)
    return heapq.nsmallest(k, found, key=lambda m: (-ratings[m], m))
