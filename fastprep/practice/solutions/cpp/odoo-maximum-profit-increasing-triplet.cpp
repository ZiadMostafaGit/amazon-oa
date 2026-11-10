// For each middle day: best profit of an earlier lower price + its profit + best profit of a later higher price,
// using two prefix-max Fenwick trees over compressed prices. O(n log n).
struct MaxBIT {
    int n;
    vector<long long> t;
    explicit MaxBIT(int n) : n(n), t(n + 1, LLONG_MIN) {}
    void update(int i, long long v) {
        for (i++; i <= n; i += i & -i) t[i] = max(t[i], v);
    }
    long long query(int i) const {  // max over positions [0, i]; i < 0 gives LLONG_MIN
        long long res = LLONG_MIN;
        for (i++; i > 0; i -= i & -i) res = max(res, t[i]);
        return res;
    }
};

int getMaximumProfit(vector<int>& price, vector<int>& profit) {
    int n = price.size();
    if (n < 3) return -1;
    vector<int> order(price);
    sort(order.begin(), order.end());
    order.erase(unique(order.begin(), order.end()), order.end());
    int m = order.size();
    auto rank = [&](int p) { return int(lower_bound(order.begin(), order.end(), p) - order.begin()); };

    const long long NEG = LLONG_MIN;
    vector<long long> left(n), right(n);
    MaxBIT bit(m);
    for (int j = 0; j < n; j++) {
        int r = rank(price[j]);
        left[j] = bit.query(r - 1);
        bit.update(r, profit[j]);
    }
    MaxBIT bit2(m);  // mirrored ranks, so "rank > r" becomes a prefix
    for (int j = n - 1; j >= 0; j--) {
        int r = rank(price[j]);
        right[j] = bit2.query(m - 1 - (r + 1));
        bit2.update(m - 1 - r, profit[j]);
    }

    long long best = NEG;
    for (int j = 0; j < n; j++)
        if (left[j] != NEG && right[j] != NEG)
            best = max(best, left[j] + profit[j] + right[j]);
    return best == NEG ? -1 : best;
}
