// Kahn's topological order; relax longest[v] = max(longest[v], longest[u] + 1) along each edge. O(n + m).
int longestDagPath(int n, vector<vector<int>>& edges) {
    vector<vector<int>> adj(n);
    vector<int> indeg(n, 0);
    for (auto& e : edges) {
        adj[e[0]].push_back(e[1]);
        indeg[e[1]]++;
    }
    vector<int> longest(n, 0);                        // most edges on a path ending at each node
    queue<int> q;
    for (int i = 0; i < n; i++)
        if (indeg[i] == 0) q.push(i);
    while (!q.empty()) {
        int u = q.front();
        q.pop();
        for (int v : adj[u]) {
            longest[v] = max(longest[v], longest[u] + 1);
            if (--indeg[v] == 0) q.push(v);
        }
    }
    return n ? *max_element(longest.begin(), longest.end()) : 0;
}
