// Backtracking DFS from every fruit cell over simple paths of 1-cells, tracking the longest. Exponential worst case.
int longestFruitPath(vector<vector<int>>& grid) {
    if (grid.empty() || grid[0].empty()) return 0;
    int r = grid.size(), c = grid[0].size();
    vector<vector<bool>> seen(r, vector<bool>(c, false));
    int best = 0;
    int di[] = {1, -1, 0, 0}, dj[] = {0, 0, 1, -1};

    function<void(int, int, int)> dfs = [&](int i, int j, int length) {
        best = max(best, length);
        seen[i][j] = true;
        for (int d = 0; d < 4; d++) {
            int a = i + di[d], b = j + dj[d];
            if (a >= 0 && a < r && b >= 0 && b < c && grid[a][b] == 1 && !seen[a][b])
                dfs(a, b, length + 1);
        }
        seen[i][j] = false;
    };

    for (int i = 0; i < r; i++)
        for (int j = 0; j < c; j++)
            if (grid[i][j] == 1) dfs(i, j, 1);
    return best;
}
