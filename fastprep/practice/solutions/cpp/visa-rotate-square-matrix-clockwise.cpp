// Build a new matrix where result[r][c] = matrix[n-1-c][r] (90 degree clockwise rotation). O(n^2).
vector<vector<int>> rotateSquareMatrixClockwise(vector<vector<int>>& matrix) {
    int n = matrix.size();
    vector<vector<int>> result(n, vector<int>(n));
    for (int r = 0; r < n; r++)
        for (int c = 0; c < n; c++) result[r][c] = matrix[n - 1 - c][r];
    return result;
}
