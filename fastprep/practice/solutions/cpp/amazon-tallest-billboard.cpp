// DP over height difference: dp[diff] = tallest shorter side; each rod goes on the taller side, the shorter side, or nowhere.
int tallestBillboard(vector<int>& rods) {
    unordered_map<int, int> dp{{0, 0}};
    auto relax = [](unordered_map<int, int>& m, int d, int low) {
        auto it = m.find(d);
        if (it == m.end() || it->second < low) m[d] = low;
    };
    for (int r : rods) {
        unordered_map<int, int> nxt(dp);
        for (auto [d, low] : dp) {
            relax(nxt, d + r, low);                              // taller side
            if (r <= d) relax(nxt, d - r, low + r);              // shorter side stays shorter
            else relax(nxt, r - d, low + d);                     // shorter side becomes taller
        }
        dp = move(nxt);
    }
    return dp[0];
}
