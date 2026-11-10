// Compress endpoints into elementary segments; each arrival is a range +1 on [start, end) and the answer is the global
// max, kept by a segment tree where mx[node] = max of children + the add pending on the node. O(n log n).
vector<int> peakConcurrencyAfterEachInsert(vector<vector<int>>& intervals) {
    vector<int> xs;
    for (auto& iv : intervals) { xs.push_back(iv[0]); xs.push_back(iv[1]); }
    sort(xs.begin(), xs.end());
    xs.erase(unique(xs.begin(), xs.end()), xs.end());
    int m = max(1, (int)xs.size() - 1);  // elementary segments [xs[i], xs[i+1])
    vector<int> mx(4 * m, 0), add(4 * m, 0);

    function<void(int, int, int, int, int)> update = [&](int node, int lo, int hi, int l, int r) {
        if (r < lo || hi < l) return;
        if (l <= lo && hi <= r) {
            mx[node]++;
            add[node]++;
            return;
        }
        int mid = (lo + hi) / 2;
        update(2 * node, lo, mid, l, r);
        update(2 * node + 1, mid + 1, hi, l, r);
        mx[node] = max(mx[2 * node], mx[2 * node + 1]) + add[node];
    };

    vector<int> out;
    for (auto& iv : intervals) {
        int l = lower_bound(xs.begin(), xs.end(), iv[0]) - xs.begin();
        int r = int(lower_bound(xs.begin(), xs.end(), iv[1]) - xs.begin()) - 1;
        update(1, 0, m - 1, l, r);
        out.push_back(mx[1]);
    }
    return out;
}
