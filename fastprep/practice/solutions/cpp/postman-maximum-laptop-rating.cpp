// Sort laptops by price, build a sparse table of rating maxima, and binary-search each query's price range. O((n + q) log n).
vector<int> maximumRatings(vector<int>& prices, vector<int>& ratings, vector<vector<int>>& queries) {
    int n = prices.size();
    if (n == 0) return vector<int>(queries.size(), -1);

    vector<int> order(n);
    iota(order.begin(), order.end(), 0);
    stable_sort(order.begin(), order.end(), [&](int a, int b) { return prices[a] < prices[b]; });
    vector<int> sortedPrices(n), base(n);
    for (int i = 0; i < n; i++) {
        sortedPrices[i] = prices[order[i]];
        base[i] = ratings[order[i]];
    }

    vector<vector<int>> table = {base};  // table[k][i] = max of base[i .. i + 2^k)
    for (int span = 1; span * 2 <= n; span *= 2) {
        const vector<int>& prev = table.back();
        vector<int> cur(n - span * 2 + 1);
        for (int i = 0; i < (int)cur.size(); i++) cur[i] = max(prev[i], prev[i + span]);
        table.push_back(cur);
    }

    vector<int> out;
    for (auto& q : queries) {
        int lo = lower_bound(sortedPrices.begin(), sortedPrices.end(), q[0]) - sortedPrices.begin();
        int hi = int(upper_bound(sortedPrices.begin(), sortedPrices.end(), q[1]) - sortedPrices.begin()) - 1;
        if (lo > hi) {
            out.push_back(-1);
            continue;
        }
        int k = 31 - __builtin_clz(hi - lo + 1);
        out.push_back(max(table[k][lo], table[k][hi - (1 << k) + 1]));
    }
    return out;
}
