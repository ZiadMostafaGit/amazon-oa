# Count 4-connected regions of 0s that never touch the grid border (closed islands).
from collections import deque
from typing import List, Optional, Any


def solve(grid: List[List[int]]) -> int:
    if not grid or not grid[0]:
        return 0
    R, C = len(grid), len(grid[0])
    seen = [[False] * C for _ in range(R)]
    count = 0
    for sr in range(R):
        for sc in range(C):
            if grid[sr][sc] != 0 or seen[sr][sc]:
                continue
            seen[sr][sc] = True
            q = deque([(sr, sc)])
            closed = True
            while q:
                r, c = q.popleft()
                if r == 0 or c == 0 or r == R - 1 or c == C - 1:
                    closed = False
                for nr, nc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
                    if 0 <= nr < R and 0 <= nc < C and grid[nr][nc] == 0 and not seen[nr][nc]:
                        seen[nr][nc] = True
                        q.append((nr, nc))
            if closed:
                count += 1
    return count
