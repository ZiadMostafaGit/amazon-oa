// Row-by-row backtracking: one queen per row, pruning attacked columns and both diagonals. O(n!).
vector<vector<string>> solveNQueens(int n) {
    if (n < 0) return {};
    vector<vector<string>> out;
    vector<int> cols(n, 0);
    vector<bool> usedCol(n, false), usedD1(2 * n, false), usedD2(2 * n, false);

    function<void(int)> place = [&](int r) {
        if (r == n) {
            vector<string> board;
            for (int c : cols) {
                string row(n, '.');
                row[c] = 'Q';
                board.push_back(row);
            }
            out.push_back(board);
            return;
        }
        for (int c = 0; c < n; c++) {
            int d1 = r - c + n, d2 = r + c;
            if (usedCol[c] || usedD1[d1] || usedD2[d2]) continue;
            cols[r] = c;
            usedCol[c] = usedD1[d1] = usedD2[d2] = true;
            place(r + 1);
            usedCol[c] = usedD1[d1] = usedD2[d2] = false;
        }
    };

    place(0);
    return out;
}
