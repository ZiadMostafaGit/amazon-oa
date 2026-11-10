// Union-find to get city 1's component; the answer is the lightest road anywhere inside it. O(m α(n)).
int minScore(int n, vector<vector<int>>& roads) {
    vector<int> parent(n + 1);
    iota(parent.begin(), parent.end(), 0);
    auto find = [&](int x) {
        while (parent[x] != x) x = parent[x] = parent[parent[x]];
        return x;
    };
    for (auto& r : roads) {
        int ra = find(r[0]), rb = find(r[1]);
        if (ra != rb) parent[ra] = rb;
    }
    int root = find(1), best = INT_MAX;
    for (auto& r : roads)
        if (find(r[0]) == root) best = min(best, r[2]);
    return best;
}
