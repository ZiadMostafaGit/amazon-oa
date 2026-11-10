// Union-find where each root tracks its component's smallest and largest label; answer is the widest component. O(m α(n)).
int maximumDifference(int g_nodes, vector<int>& g_from, vector<int>& g_to) {
    vector<int> parent(g_nodes + 1), lo(g_nodes + 1), hi(g_nodes + 1);
    iota(parent.begin(), parent.end(), 0);
    iota(lo.begin(), lo.end(), 0);
    iota(hi.begin(), hi.end(), 0);
    auto find = [&](int x) {
        while (parent[x] != x) x = parent[x] = parent[parent[x]];
        return x;
    };
    for (size_t i = 0; i < min(g_from.size(), g_to.size()); i++) {
        int ra = find(g_from[i]), rb = find(g_to[i]);
        if (ra == rb) continue;
        parent[ra] = rb;
        lo[rb] = min(lo[rb], lo[ra]);
        hi[rb] = max(hi[rb], hi[ra]);
    }
    int best = 0;
    for (int v = 1; v <= g_nodes; v++)
        if (parent[v] == v) best = max(best, hi[v] - lo[v]);
    return best;
}
