// 2D prefix sums, then each output cell is one clipped rectangle query. O(m * n).
vector<vector<int>> matrixRegionSum(vector<vector<int>>& matrix, int r) {
    int m = matrix.size();
    int n = m ? matrix[0].size() : 0;
    vector<vector<long long>> pre(m + 1, vector<long long>(n + 1, 0));
    for (int i = 0; i < m; i++) {
        long long running = 0;
        for (int j = 0; j < n; j++) {
            running += matrix[i][j];
            pre[i + 1][j + 1] = pre[i][j + 1] + running;
        }
    }
    vector<vector<int>> out(m, vector<int>(n, 0));
    for (int i = 0; i < m; i++) {
        int r1 = max(0, i - r), r2 = min(m - 1, i + r) + 1;
        for (int j = 0; j < n; j++) {
            int c1 = max(0, j - r), c2 = min(n - 1, j + r) + 1;
            out[i][j] = pre[r2][c2] - pre[r2][c1] - pre[r1][c2] + pre[r1][c1];
        }
    }
    return out;
}
