# Walk all 8 directions from the target; a run of opponent pieces closed by the player's piece is flipped. No capture -> board unchanged.
from typing import List, Optional, Any


def solve(board: List[str], row: int, col: int, player: str) -> List[str]:
    R = len(board)
    if R == 0:
        return board
    C = len(board[0])
    if not (0 <= row < R and 0 <= col < C) or board[row][col] != '.':
        return list(board)
    opp = 'W' if player == 'B' else 'B'
    g = [list(r) for r in board]
    flips = []
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            if dr == 0 and dc == 0:
                continue
            r, c = row + dr, col + dc
            line = []
            while 0 <= r < R and 0 <= c < C and g[r][c] == opp:
                line.append((r, c))
                r += dr
                c += dc
            if line and 0 <= r < R and 0 <= c < C and g[r][c] == player:
                flips.extend(line)
    if not flips:
        return list(board)
    g[row][col] = player
    for r, c in flips:
        g[r][c] = player
    return [''.join(x) for x in g]
