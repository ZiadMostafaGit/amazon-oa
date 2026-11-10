// Union-find over the upper triangle of the adjacency matrix; every successful union merges two provinces. O(n^2 α(n)).
int findCircleNum(vector<vector<int>>& isConnected) {
    int n = isConnected.size();
    vector<int> parent(n);
    iota(parent.begin(), parent.end(), 0);
    auto find = [&](int x) {
        while (parent[x] != x) x = parent[x] = parent[parent[x]];   // path halving
        return x;
    };
    int groups = n;
    for (int i = 0; i < n; i++)
        for (int j = i + 1; j < n; j++) {
            if (!isConnected[i][j]) continue;
            int a = find(i), b = find(j);
            if (a != b) { parent[a] = b; groups--; }
        }
    return groups;
}
