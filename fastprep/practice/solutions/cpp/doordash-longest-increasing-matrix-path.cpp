// Topological peeling: edges go from smaller to larger neighbours; the number of layers is the longest increasing path. O(rows * cols).
int longestIncreasingPath(vector<vector<int>>& matrix) {
    int rows = matrix.size(), cols = matrix[0].size();
    const int DR[] = {1, -1, 0, 0}, DC[] = {0, 0, 1, -1};
    auto inside = [&](int r, int c) { return r >= 0 && r < rows && c >= 0 && c < cols; };
    vector<vector<int>> indeg(rows, vector<int>(cols, 0));   // number of smaller neighbours
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++)
            for (int d = 0; d < 4; d++) {
                int nr = r + DR[d], nc = c + DC[d];
                if (inside(nr, nc) && matrix[nr][nc] < matrix[r][c]) indeg[r][c]++;
            }
    vector<pair<int, int>> layer;
    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++)
            if (indeg[r][c] == 0) layer.push_back({r, c});
    int length = 0;
    while (!layer.empty()) {
        length++;
        vector<pair<int, int>> nxt;
        for (auto [r, c] : layer)
            for (int d = 0; d < 4; d++) {
                int nr = r + DR[d], nc = c + DC[d];
                if (inside(nr, nc) && matrix[nr][nc] > matrix[r][c] && --indeg[nr][nc] == 0) nxt.push_back({nr, nc});
            }
        layer = move(nxt);
    }
    return length;
}
