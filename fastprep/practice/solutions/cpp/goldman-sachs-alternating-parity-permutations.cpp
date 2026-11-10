// Backtracking in increasing value order, only placing v when its parity differs from the previous value. O(n * n!).
vector<vector<int>> alternatingParityPermutations(int n) {
    vector<vector<int>> res;
    vector<bool> used(n + 1, false);
    vector<int> cur;

    function<void()> bt = [&]() {
        if ((int)cur.size() == n) {
            res.push_back(cur);
            return;
        }
        for (int v = 1; v <= n; v++) {
            if (!used[v] && (cur.empty() || (cur.back() - v) % 2 != 0)) {
                used[v] = true;
                cur.push_back(v);
                bt();
                cur.pop_back();
                used[v] = false;
            }
        }
    };

    bt();
    return res;
}
