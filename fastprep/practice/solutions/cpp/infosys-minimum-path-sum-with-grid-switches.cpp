// Grid DP with two layers (which grid we stand on); after entering a cell, allow one switch there. O(R * C).
int minPathSumWithGridSwitches(vector<vector<int>>& grid1, vector<vector<int>>& grid2, int switchCost) {
    int rows = grid1.size(), cols = grid1[0].size();
    const long long INF = LLONG_MAX / 4;
    vector<vector<int>>* g[2] = {&grid1, &grid2};
    vector<vector<long long>> prev(2, vector<long long>(cols, INF));
    for (int r = 0; r < rows; r++) {
        vector<vector<long long>> cur(2, vector<long long>(cols, INF));
        for (int c = 0; c < cols; c++) {
            for (int k = 0; k < 2; k++) {
                long long come = 0;
                if (r || c) come = min(r ? prev[k][c] : INF, c ? cur[k][c - 1] : INF);
                cur[k][c] = come + (*g[k])[r][c];
            }
            long long a = cur[0][c], b = cur[1][c];
            cur[0][c] = min(a, b + switchCost);
            cur[1][c] = min(b, a + switchCost);
        }
        prev = move(cur);
    }
    return min(prev[0][cols - 1], prev[1][cols - 1]);
}
