// Offline coordinate compression, then a segment tree over elementary segments with lazy range assignment
// (tracked = 1 / 0) and range-minimum queries: a range is fully tracked iff its min is 1. O(q log q).
vector<bool> rangeModule(vector<string>& operations, vector<vector<int>>& ranges) {
    vector<int> xs;
    for (auto& r : ranges) { xs.push_back(r[0]); xs.push_back(r[1]); }
    sort(xs.begin(), xs.end());
    xs.erase(unique(xs.begin(), xs.end()), xs.end());
    int m = max(1, (int)xs.size() - 1);
    vector<int> mn(4 * m, 0), lazy(4 * m, -1);

    auto push = [&](int node) {
        if (lazy[node] != -1) {
            for (int ch : {2 * node, 2 * node + 1}) mn[ch] = lazy[ch] = lazy[node];
            lazy[node] = -1;
        }
    };
    function<void(int, int, int, int, int, int)> assign = [&](int node, int lo, int hi, int l, int r, int v) {
        if (r < lo || hi < l) return;
        if (l <= lo && hi <= r) {
            mn[node] = lazy[node] = v;
            return;
        }
        push(node);
        int mid = (lo + hi) / 2;
        assign(2 * node, lo, mid, l, r, v);
        assign(2 * node + 1, mid + 1, hi, l, r, v);
        mn[node] = min(mn[2 * node], mn[2 * node + 1]);
    };
    function<int(int, int, int, int, int)> query = [&](int node, int lo, int hi, int l, int r) -> int {
        if (r < lo || hi < l) return 1;
        if (l <= lo && hi <= r) return mn[node];
        push(node);
        int mid = (lo + hi) / 2;
        return min(query(2 * node, lo, mid, l, r), query(2 * node + 1, mid + 1, hi, l, r));
    };

    vector<bool> out;
    size_t q = min(operations.size(), ranges.size());
    for (size_t i = 0; i < q; i++) {
        int l = lower_bound(xs.begin(), xs.end(), ranges[i][0]) - xs.begin();
        int r = int(lower_bound(xs.begin(), xs.end(), ranges[i][1]) - xs.begin()) - 1;
        if (operations[i] == "addRange") assign(1, 0, m - 1, l, r, 1);
        else if (operations[i] == "removeRange") assign(1, 0, m - 1, l, r, 0);
        else out.push_back(query(1, 0, m - 1, l, r) == 1);
    }
    return out;
}
