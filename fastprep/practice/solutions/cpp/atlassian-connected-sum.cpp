// Union-find over nodes 1..n, then add ceil(sqrt(size)) for each component. O(m α(n) + n).
int connectedSum(int n, vector<int>& graphFrom, vector<int>& graphTo) {
    vector<int> parent(n + 1), size(n + 1, 1);
    iota(parent.begin(), parent.end(), 0);
    auto find = [&](int x) {
        int root = x;
        while (parent[root] != root) root = parent[root];
        while (parent[x] != root) { int next = parent[x]; parent[x] = root; x = next; }
        return root;
    };
    for (size_t i = 0; i < min(graphFrom.size(), graphTo.size()); i++) {
        int ra = find(graphFrom[i]), rb = find(graphTo[i]);
        if (ra == rb) continue;
        if (size[ra] < size[rb]) swap(ra, rb);
        parent[rb] = ra;
        size[ra] += size[rb];
    }
    long long total = 0;
    for (int node = 1; node <= n; node++) {
        if (find(node) != node) continue;
        long long s = size[node], r = sqrtl(s);
        while (r * r < s) r++;                        // integer ceil(sqrt(s))
        while ((r - 1) * (r - 1) >= s) r--;
        total += r;
    }
    return (int)total;
}
