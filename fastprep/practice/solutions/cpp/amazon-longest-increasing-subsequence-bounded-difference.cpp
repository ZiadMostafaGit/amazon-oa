// DP over compressed values with a max segment tree: dp[x] = 1 + max dp[v] over seen v in [x-k, x-1]. O(n log n).
int solve(vector<int>& arr, int k) {
    if (arr.empty()) return 0;
    vector<int> vals(arr);
    sort(vals.begin(), vals.end());
    vals.erase(unique(vals.begin(), vals.end()), vals.end());
    int m = vals.size();
    int size = 1;
    while (size < m) size <<= 1;
    vector<int> tree(2 * size, 0);

    auto update = [&](int pos, int value) {
        int i = pos + size;
        if (tree[i] >= value) return;
        tree[i] = value;
        for (i >>= 1; i; i >>= 1) {
            int nw = max(tree[2 * i], tree[2 * i + 1]);
            if (tree[i] == nw) break;
            tree[i] = nw;
        }
    };
    auto query = [&](int lo, int hi) {  // inclusive [lo, hi]
        if (lo > hi) return 0;
        int res = 0;
        for (lo += size, hi += size + 1; lo < hi; lo >>= 1, hi >>= 1) {
            if (lo & 1) res = max(res, tree[lo++]);
            if (hi & 1) res = max(res, tree[--hi]);
        }
        return res;
    };

    int best = 0;
    for (int x : arr) {
        int idx = lower_bound(vals.begin(), vals.end(), x) - vals.begin();
        int left = lower_bound(vals.begin(), vals.end(), (long long)x - k) - vals.begin();  // values in [x-k, x)
        int cur = query(left, idx - 1) + 1;
        best = max(best, cur);
        update(idx, cur);
    }
    return best;
}
