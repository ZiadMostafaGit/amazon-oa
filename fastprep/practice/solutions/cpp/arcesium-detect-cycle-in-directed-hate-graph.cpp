// Kahn's topological sort: a directed cycle exists iff some node is never dequeued. O(n + m).
bool hasDirectedHateCycle(int n, vector<vector<int>>& hatePairs) {
    vector<vector<int>> adj(n);
    vector<int> indeg(n, 0);
    auto at = [n](int x) { return x < 0 ? x + n : x; };   // negative ids count from the end, as in the reference
    for (auto& p : hatePairs) {
        adj[at(p[0])].push_back(at(p[1]));
        indeg[at(p[1])]++;
    }
    queue<int> q;
    for (int i = 0; i < n; i++)
        if (indeg[i] == 0) q.push(i);
    int seen = 0;
    while (!q.empty()) {
        int u = q.front();
        q.pop();
        seen++;
        for (int v : adj[u])
            if (--indeg[v] == 0) q.push(v);
    }
    return seen != n;
}
