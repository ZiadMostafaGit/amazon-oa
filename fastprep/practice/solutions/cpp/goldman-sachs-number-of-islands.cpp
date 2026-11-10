// Iterative DFS flood fill from each unseen '1'; each fill is one island. O(rows * cols).
int numIslands(vector<string>& grid) {
    if (grid.empty() || grid[0].empty()) return 0;
    int rows = grid.size(), cols = grid[0].size();
    vector<vector<bool>> seen(rows, vector<bool>(cols, false));
    const int DR[] = {-1, 1, 0, 0}, DC[] = {0, 0, -1, 1};
    int count = 0;
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++) {
            if (grid[r][c] != '1' || seen[r][c]) continue;
            count++;
            seen[r][c] = true;
            vector<pair<int, int>> stack{{r, c}};
            while (!stack.empty()) {
                auto [i, j] = stack.back();
                stack.pop_back();
                for (int d = 0; d < 4; d++) {
                    int ni = i + DR[d], nj = j + DC[d];
                    if (ni >= 0 && ni < rows && nj >= 0 && nj < cols && !seen[ni][nj] && grid[ni][nj] == '1') {
                        seen[ni][nj] = true;
                        stack.push_back({ni, nj});
                    }
                }
            }
        }
    return count;
}
