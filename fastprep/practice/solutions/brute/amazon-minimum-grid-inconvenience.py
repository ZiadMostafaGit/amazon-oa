# Brute force from the statement: try every 0 cell (and building nothing),
# compute the max over 0 cells of the Chebyshev distance to the nearest 1.
def brute(grid):
    n, m = len(grid), len(grid[0]) if grid else 0
    cells = [(r, c) for r in range(n) for c in range(m)]

    def incon(g):
        ones = [(r, c) for r, c in cells if g[r][c] == 1]
        zeros = [(r, c) for r, c in cells if g[r][c] == 0]
        if not zeros:
            return 0
        if not ones:
            return float("inf")
        return max(min(max(abs(r - a), abs(c - b)) for a, b in ones) for r, c in zeros)

    best = incon(grid)
    for r, c in cells:
        if grid[r][c] == 0:
            g = [row[:] for row in grid]
            g[r][c] = 1
            best = min(best, incon(g))
    return best
