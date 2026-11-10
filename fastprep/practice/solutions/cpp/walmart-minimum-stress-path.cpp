// Minimax path via Kruskal: add edges by increasing weight until source and destination connect. O(m log m).
int getMinimumStress(int graph_nodes, vector<int>& graph_from, vector<int>& graph_to, vector<int>& graph_weight, int source, int destination) {
    if (source == destination) return 0;
    int size = max(graph_nodes + 1, 0);
    vector<int> parent(size), rank(size, 0);
    iota(parent.begin(), parent.end(), 0);
    auto find = [&](int x) {
        if (x < 0) x += size;                         // a negative id counts from the end, as in the reference
        while (parent[x] != x) x = parent[x] = parent[parent[x]];
        return x;
    };
    auto unite = [&](int a, int b) {
        int ra = find(a), rb = find(b);
        if (ra == rb) return;
        if (rank[ra] < rank[rb]) swap(ra, rb);
        parent[rb] = ra;
        if (rank[ra] == rank[rb]) rank[ra]++;
    };
    vector<tuple<int, int, int>> edges;               // (weight, from, to)
    size_t m = min({graph_from.size(), graph_to.size(), graph_weight.size()});
    for (size_t i = 0; i < m; i++) edges.emplace_back(graph_weight[i], graph_from[i], graph_to[i]);
    sort(edges.begin(), edges.end());
    for (auto& [w, u, v] : edges) {
        unite(u, v);
        if (find(source) == find(destination)) return w;
    }
    return -1;
}
