// Multi-source BFS from all infected cells, one level per minute; -1 if some healthy cell is never reached. O(rows * cols).
int minimumMinutesToInfectAll(vector<vector<int>>& grid) {
    if (grid.empty() || grid[0].empty()) return 0;
    int rows = grid.size(), cols = grid[0].size();
    queue<pair<int, int>> q;
    vector<vector<bool>> seen(rows, vector<bool>(cols, false));
    int fresh = 0;
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++) {
            if (grid[r][c] == 2) { q.push({r, c}); seen[r][c] = true; }
            else if (grid[r][c] == 1) fresh++;
        }
    if (fresh == 0) return 0;

    const int DR[] = {1, -1, 0, 0}, DC[] = {0, 0, 1, -1};
    int minutes = 0;
    while (!q.empty() && fresh) {
        minutes++;
        for (int k = q.size(); k > 0; k--) {
            auto [r, c] = q.front();
            q.pop();
            for (int d = 0; d < 4; d++) {
                int nr = r + DR[d], nc = c + DC[d];
                if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && !seen[nr][nc] && grid[nr][nc] == 1) {
                    seen[nr][nc] = true;
                    fresh--;
                    q.push({nr, nc});
                }
            }
        }
    }
    return fresh ? -1 : minutes;
}
