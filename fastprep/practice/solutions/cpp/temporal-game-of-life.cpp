// One simultaneous step: count each cell's eight neighbours on the ORIGINAL board, write into a new board. O(m * n).
vector<vector<int>> gameOfLife(vector<vector<int>>& board) {
    int m = board.size(), n = board[0].size();
    vector<vector<int>> out(m, vector<int>(n, 0));
    for (int r = 0; r < m; r++) {
        for (int c = 0; c < n; c++) {
            int live = 0;
            for (int dr = -1; dr <= 1; dr++)
                for (int dc = -1; dc <= 1; dc++) {
                    int rr = r + dr, cc = c + dc;
                    if ((dr || dc) && rr >= 0 && rr < m && cc >= 0 && cc < n) live += board[rr][cc];
                }
            if (board[r][c] == 1) out[r][c] = (live == 2 || live == 3);
            else out[r][c] = (live == 3);
        }
    }
    return out;
}
