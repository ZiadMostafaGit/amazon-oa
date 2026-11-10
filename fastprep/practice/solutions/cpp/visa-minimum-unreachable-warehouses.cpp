// Union-find tracking each component's size and edge count; a tree component (edges == size - 1) forces one unreachable node. O(m α(n)).
int minimumUnreachableWarehouses(int warehouseNodes, vector<int>& warehouseFrom, vector<int>& warehouseTo) {
    int n = warehouseNodes;
    vector<int> parent(n + 1), size(n + 1, 1), edges(n + 1, 0);
    iota(parent.begin(), parent.end(), 0);
    auto find = [&](int x) {
        while (parent[x] != x) x = parent[x] = parent[parent[x]];
        return x;
    };
    for (size_t i = 0; i < min(warehouseFrom.size(), warehouseTo.size()); i++) {
        int ra = find(warehouseFrom[i]), rb = find(warehouseTo[i]);
        if (ra != rb) {
            if (size[ra] < size[rb]) swap(ra, rb);
            parent[rb] = ra;
            size[ra] += size[rb];
            edges[ra] += edges[rb];
        }
        edges[ra]++;
    }
    int count = 0;
    for (int v = 1; v <= n; v++)
        if (find(v) == v && edges[v] == size[v] - 1) count++;
    return count;
}
