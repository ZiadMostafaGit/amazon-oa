// Difference array: +units at start, -units after end, then a running sum gives each slot's total. O(n + bookings).
vector<int> solve(vector<vector<int>>& bookings, int n) {
    vector<long long> diff(n + 2, 0);
    for (auto& b : bookings) {
        diff[b[0]] += b[2];
        diff[b[1] + 1] -= b[2];
    }
    vector<int> out;
    long long run = 0;
    for (int slot = 1; slot <= n; slot++) {
        run += diff[slot];
        out.push_back(run);
    }
    return out;
}
