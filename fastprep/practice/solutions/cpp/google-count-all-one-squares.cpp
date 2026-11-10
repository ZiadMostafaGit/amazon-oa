// side[r][c] = largest all-ones square with bottom-right corner (r, c); it also equals the squares ending there. O(R * C).
int countSquares(vector<vector<int>>& matrix) {
    int cols = matrix[0].size();
    vector<int> prev(cols + 1, 0), cur(cols + 1, 0);
    int total = 0;
    for (auto& row : matrix) {
        fill(cur.begin(), cur.end(), 0);
        for (int c = 1; c <= cols; c++) {
            if (row[c - 1]) {
                cur[c] = 1 + min({prev[c], cur[c - 1], prev[c - 1]});
                total += cur[c];
            }
        }
        swap(prev, cur);
    }
    return total;
}
