# Backtracking DFS from every cell, marking the path in place; letter-count pruning
# and searching from the rarer end keep the branching small.
from collections import Counter
from typing import List, Optional, Any


def wordExists(board: List[List[str]], word: str) -> bool:
    if not board or not board[0]:
        return False
    R, C = len(board), len(board[0])
    if len(word) > R * C:
        return False
    have = Counter(ch for row in board for ch in row)
    need = Counter(word)
    if any(have[ch] < n for ch, n in need.items()):
        return False
    if have[word[0]] > have[word[-1]]:
        word = word[::-1]
    g = [list(row) for row in board]
    L = len(word)

    def dfs(r, c, i):
        if g[r][c] != word[i]:
            return False
        if i == L - 1:
            return True
        g[r][c] = None
        for nr, nc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
            if 0 <= nr < R and 0 <= nc < C and dfs(nr, nc, i + 1):
                g[r][c] = word[i]
                return True
        g[r][c] = word[i]
        return False

    return any(dfs(r, c, 0) for r in range(R) for c in range(C))
