// 2D prefix sums + binary search on k (the largest k x k sum only grows with k since entries are positive). O(n * m * log min(n, m)).
int maxSize(vector<vector<int>>& matrix, int threshold) {
    int n = matrix.size();
    if (n == 0) return 0;
    int m = matrix[0].size();
    vector<vector<long long>> pre(n + 1, vector<long long>(m + 1, 0));
    for (int i = 0; i < n; i++) {
        long long run = 0;
        for (int j = 0; j < m; j++) {
            run += matrix[i][j];
            pre[i + 1][j + 1] = pre[i][j + 1] + run;
        }
    }
    auto ok = [&](int k) {
        if (k > n || k > m) return false;
        for (int i = 0; i + k <= n; i++)
            for (int j = 0; j + k <= m; j++)
                if (pre[i + k][j + k] - pre[i + k][j] - pre[i][j + k] + pre[i][j] > threshold) return false;
        return true;
    };
    int lo = 1, hi = min(n, m), best = 0;
    while (lo <= hi) {
        int mid = (lo + hi) / 2;
        if (ok(mid)) {
            best = mid;
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    return best;
}
