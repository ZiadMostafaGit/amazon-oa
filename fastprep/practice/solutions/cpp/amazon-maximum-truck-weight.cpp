// Kruskal from the strongest road down; the limit of the road that first joins start and end is the answer. O(m log m).
int maximumTruckWeight(int n, vector<vector<int>>& roads, int start, int end) {
    vector<int> parent(n), rank(n, 0);
    iota(parent.begin(), parent.end(), 0);
    auto find = [&](int x) {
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
    vector<vector<int>> sorted = roads;
    stable_sort(sorted.begin(), sorted.end(), [](const vector<int>& a, const vector<int>& b) { return a[2] > b[2]; });
    for (auto& r : sorted) {
        unite(r[0], r[1]);
        if (find(start) == find(end)) return r[2];
    }
    return -1;
}
