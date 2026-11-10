// ways[r][c] = ways from above + ways from the left, kept as one rolling row. O(m * n).
long long uniquePaths(int m, int n) {
    vector<long long> row(n, 1);
    for (int r = 1; r < m; r++)
        for (int c = 1; c < n; c++)
            row[c] += row[c - 1];
    return row[n - 1];
}
