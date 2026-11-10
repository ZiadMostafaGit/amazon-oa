// Value -> cell lookup plus row/column/diagonal counters updated per call, stopping at the first full line. O(n^2 + calls).
vector<int> firstMingo(vector<vector<int>>& board, vector<int>& called) {
    int n = board.size();
    unordered_map<int, pair<int, int>> pos;
    for (int r = 0; r < n; r++)
        for (int c = 0; c < n; c++) pos[board[r][c]] = {r, c};
    vector<int> rows(n, 0), cols(n, 0);
    int diag = 0;
    set<pair<int, int>> marked;
    for (int i = 0; i < (int)called.size(); i++) {
        auto it = pos.find(called[i]);
        if (it == pos.end() || !marked.insert(it->second).second) continue;
        auto [r, c] = it->second;
        rows[r]++;
        cols[c]++;
        if (r == c) diag++;
        if (rows[r] == n || cols[c] == n || diag == n) return {1, i + 1};
    }
    return {0, (int)called.size()};
}
