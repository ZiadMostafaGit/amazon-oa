// Backtracking with bitmask candidates per row, column and box, always filling the cell with fewest candidates (MRV).
vector<vector<char>> solveSudoku(vector<vector<char>>& board) {
    vector<vector<char>> grid(board);
    int rows[9] = {0}, cols[9] = {0}, boxes[9] = {0};
    vector<pair<int, int>> empties;

    for (int r = 0; r < 9; r++)
        for (int c = 0; c < 9; c++) {
            char ch = grid[r][c];
            if (ch == '.') {
                empties.push_back({r, c});
            } else {
                int bit = 1 << (ch - '0');
                rows[r] |= bit;
                cols[c] |= bit;
                boxes[(r / 3) * 3 + c / 3] |= bit;
            }
        }

    const int full = 0x3FE;  // bits 1..9

    function<bool(int)> solve = [&](int k) -> bool {
        if (k == (int)empties.size()) return true;
        int best = k, bestCount = 10, bestMask = 0;
        for (int i = k; i < (int)empties.size(); i++) {
            auto [r, c] = empties[i];
            int mask = full & ~(rows[r] | cols[c] | boxes[(r / 3) * 3 + c / 3]);
            int cnt = __builtin_popcount(mask);
            if (cnt < bestCount) {
                bestCount = cnt;
                best = i;
                bestMask = mask;
                if (cnt <= 1) break;
            }
        }
        if (bestCount == 0) return false;
        swap(empties[k], empties[best]);
        auto [r, c] = empties[k];
        int b = (r / 3) * 3 + c / 3;
        int mask = bestMask;
        while (mask) {
            int bit = mask & -mask;
            mask -= bit;
            int d = __builtin_ctz(bit);
            rows[r] |= bit; cols[c] |= bit; boxes[b] |= bit;
            grid[r][c] = char('0' + d);
            if (solve(k + 1)) return true;
            rows[r] &= ~bit; cols[c] &= ~bit; boxes[b] &= ~bit;
            grid[r][c] = '.';
        }
        swap(empties[k], empties[best]);
        return false;
    };

    solve(0);
    return grid;
}
