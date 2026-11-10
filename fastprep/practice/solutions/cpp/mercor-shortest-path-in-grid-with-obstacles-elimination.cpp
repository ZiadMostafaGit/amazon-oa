// BFS over (cell, eliminations left), keeping per cell the most eliminations left on arrival to prune. O(m * n * k).
int shortestPath(vector<vector<int>>& grid, int k) {
    int m = grid.size(), n = grid[0].size();
    if (m == 1 && n == 1) return 0;
    if (k >= m + n - 3) return m + n - 2;            // enough to bulldoze a straight Manhattan path
    vector<vector<int>> best(m, vector<int>(n, -1));
    best[0][0] = k;
    queue<array<int, 3>> q;
    q.push({0, 0, k});
    const int DR[] = {1, -1, 0, 0}, DC[] = {0, 0, 1, -1};
    int steps = 0;
    while (!q.empty()) {
        steps++;
        for (int s = q.size(); s > 0; s--) {
            auto [r, c, rem] = q.front();
            q.pop();
            for (int d = 0; d < 4; d++) {
                int nr = r + DR[d], nc = c + DC[d];
                if (nr < 0 || nr >= m || nc < 0 || nc >= n) continue;
                int nrem = rem - grid[nr][nc];
                if (nrem < 0) continue;
                if (nr == m - 1 && nc == n - 1) return steps;
                if (best[nr][nc] >= nrem) continue;
                best[nr][nc] = nrem;
                q.push({nr, nc, nrem});
            }
        }
    }
    return -1;
}
