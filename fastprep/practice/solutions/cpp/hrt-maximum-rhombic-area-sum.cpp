// Row prefix sums; for each valid center add the horizontal slice of the diamond in each row. O(rows * cols * r).
int maximumRhombicSum(vector<vector<int>>& matrix, int r) {
    int rows = matrix.size();
    int cols = rows ? matrix[0].size() : 0;
    vector<vector<long long>> pre(rows, vector<long long>(cols + 1, 0));
    for (int i = 0; i < rows; i++)
        for (int j = 0; j < (int)matrix[i].size() && j < cols; j++) pre[i][j + 1] = pre[i][j] + matrix[i][j];
    int k = r - 1;  // the diamond's radius around its center
    bool found = false;
    long long best = 0;
    for (int cr = k; cr < rows - k; cr++) {
        for (int cc = k; cc < cols - k; cc++) {
            long long total = 0;
            for (int d = -k; d <= k; d++) {
                int w = k - abs(d);
                total += pre[cr + d][cc + w + 1] - pre[cr + d][cc - w];
            }
            if (!found || total > best) {
                best = total;
                found = true;
            }
        }
    }
    return best;
}
