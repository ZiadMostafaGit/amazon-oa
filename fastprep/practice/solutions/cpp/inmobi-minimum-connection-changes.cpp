// Union-find: with at least n-1 wires, components - 1 moves connect everything; otherwise impossible. O(m α(n)).
int minimumConnectionChanges(int n, vector<vector<int>>& connections) {
    if ((long long)connections.size() < n - 1) return -1;
    vector<int> parent(n + 1), rank(n + 1, 0);
    iota(parent.begin(), parent.end(), 0);
    auto find = [&](int x) {
        int root = x;
        while (parent[root] != root) root = parent[root];
        while (parent[x] != root) { int next = parent[x]; parent[x] = root; x = next; }
        return root;
    };
    int components = n;
    for (auto& c : connections) {
        int ra = find(c[0]), rb = find(c[1]);
        if (ra == rb) continue;
        if (rank[ra] < rank[rb]) swap(ra, rb);
        parent[rb] = ra;
        if (rank[ra] == rank[rb]) rank[ra]++;
        components--;
    }
    return components - 1;
}
