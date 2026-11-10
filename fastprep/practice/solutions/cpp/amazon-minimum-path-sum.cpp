// DP over one rolling row: each cell = its value + min(path from above, path from the left). O(R * C).
int minimumPathSum(vector<vector<int>>& grid) {
    int rows = grid.size(), cols = grid[0].size();
    vector<int> dp(cols);
    dp[0] = grid[0][0];
    for (int c = 1; c < cols; c++) dp[c] = dp[c - 1] + grid[0][c];
    for (int r = 1; r < rows; r++) {
        dp[0] += grid[r][0];
        for (int c = 1; c < cols; c++)
            dp[c] = min(dp[c - 1], dp[c]) + grid[r][c];
    }
    return dp[cols - 1];
}
