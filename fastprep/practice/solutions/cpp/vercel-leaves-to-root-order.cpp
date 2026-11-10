// Reverse Kahn's algorithm: peel nodes with no children layer by layer (each layer sorted); a leftover means a cycle. O(n log n + m).
vector<int> leavesToRoots(int n, vector<vector<int>>& edges) {
    n = max(n, 0);
    vector<vector<int>> parents(n);
    vector<int> outdeg(n, 0);
    for (auto& e : edges) {
        parents[e[1]].push_back(e[0]);
        outdeg[e[0]]++;
    }
    vector<int> order, layer;
    for (int i = 0; i < n; i++)
        if (outdeg[i] == 0) layer.push_back(i);
    while (!layer.empty()) {
        order.insert(order.end(), layer.begin(), layer.end());
        vector<int> nxt;
        for (int c : layer)
            for (int p : parents[c])
                if (--outdeg[p] == 0) nxt.push_back(p);
        sort(nxt.begin(), nxt.end());
        layer = move(nxt);
    }
    return (int)order.size() == n ? order : vector<int>{};
}
