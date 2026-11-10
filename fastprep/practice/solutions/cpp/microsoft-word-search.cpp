// Backtracking DFS from every cell, marking the path in place. O(R * C * 3^L).
bool wordExists(vector<vector<char>>& board, string& word) {
    if (word.empty()) return true;
    if (board.empty() || board[0].empty()) return false;
    int rows = board.size(), cols = board[0].size();
    if ((long long)rows * cols < (long long)word.size()) return false;
    vector<vector<char>> grid(board);
    int dr[] = {1, -1, 0, 0}, dc[] = {0, 0, 1, -1};

    function<bool(int, int, int)> dfs = [&](int r, int c, int k) -> bool {
        if (grid[r][c] != word[k]) return false;
        if (k == (int)word.size() - 1) return true;
        char tmp = grid[r][c];
        grid[r][c] = '\0';
        for (int d = 0; d < 4; d++) {
            int nr = r + dr[d], nc = c + dc[d];
            if (nr >= 0 && nr < rows && nc >= 0 && nc < cols && dfs(nr, nc, k + 1)) {
                grid[r][c] = tmp;
                return true;
            }
        }
        grid[r][c] = tmp;
        return false;
    };

    for (int r = 0; r < rows; r++)
        for (int c = 0; c < cols; c++)
            if (dfs(r, c, 0)) return true;
    return false;
}
