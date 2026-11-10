// Cost is the min of |dx| and |dy|, so only neighbours in x-order and y-order can be MST edges: Kruskal on 2(n-1) candidates. O(n log n).
int minCostToConnectServers(vector<int>& x, vector<int>& y) {
    int n = x.size();
    vector<tuple<long long, int, int>> edges;
    for (const vector<int>* coord : {&x, &y}) {
        const vector<int>& c = *coord;
        vector<int> order(n);
        iota(order.begin(), order.end(), 0);
        stable_sort(order.begin(), order.end(), [&](int a, int b) { return c[a] < c[b]; });
        for (int i = 0; i + 1 < n; i++)
            edges.emplace_back((long long)c[order[i + 1]] - c[order[i]], order[i], order[i + 1]);
    }
    sort(edges.begin(), edges.end());

    vector<int> parent(n), size(n, 1);
    iota(parent.begin(), parent.end(), 0);
    auto find = [&](int v) {
        while (parent[v] != v) v = parent[v] = parent[parent[v]];
        return v;
    };
    long long total = 0;
    int joined = 0;
    for (auto& [w, a, b] : edges) {
        int ra = find(a), rb = find(b);
        if (ra == rb) continue;
        if (size[ra] < size[rb]) swap(ra, rb);
        parent[rb] = ra;
        size[ra] += size[rb];
        total += w;
        if (++joined == n - 1) break;
    }
    return (int)total;
}
