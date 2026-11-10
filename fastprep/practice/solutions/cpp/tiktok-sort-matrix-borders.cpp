// Peel concentric layers, collect each border clockwise, sort it, write it back. O(m*n log(m*n)).
vector<vector<int>> sortMatrixBorderLayers(vector<vector<int>>& matrix) {
    if (matrix.empty() || matrix[0].empty()) return matrix;
    int m = matrix.size(), n = matrix[0].size();
    vector<vector<int>> grid = matrix;
    int top = 0, bottom = m - 1, left = 0, right = n - 1;
    while (top <= bottom && left <= right) {
        vector<pair<int, int>> path;
        for (int c = left; c <= right; c++) path.push_back({top, c});
        for (int r = top + 1; r <= bottom; r++) path.push_back({r, right});
        if (bottom > top)
            for (int c = right - 1; c >= left; c--) path.push_back({bottom, c});
        if (right > left)
            for (int r = bottom - 1; r > top; r--) path.push_back({r, left});

        vector<int> vals;
        for (auto [r, c] : path) vals.push_back(grid[r][c]);
        sort(vals.begin(), vals.end());
        for (size_t i = 0; i < path.size(); i++) grid[path[i].first][path[i].second] = vals[i];

        top++; bottom--; left++; right--;
    }
    return grid;
}
