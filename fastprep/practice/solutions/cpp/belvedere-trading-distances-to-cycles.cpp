// Peel degree-1 nodes repeatedly; what remains lies on a cycle. Then multi-source BFS from the cycle nodes. O(n + m).
vector<int> distancesToCycles(int n, vector<vector<int>>& edges) {
    n = max(n, 0);
    vector<vector<int>> adj(n);
    vector<int> deg(n, 0);
    for (auto& e : edges) {
        adj[e[0]].push_back(e[1]);
        adj[e[1]].push_back(e[0]);
        deg[e[0]]++;
        deg[e[1]]++;
    }
    vector<bool> removed(n, false);
    queue<int> q;
    for (int i = 0; i < n; i++)
        if (deg[i] == 1) q.push(i);
    while (!q.empty()) {
        int u = q.front();
        q.pop();
        removed[u] = true;
        for (int v : adj[u])
            if (!removed[v] && --deg[v] == 1) q.push(v);
    }
    vector<int> dist(n, -1);
    for (int i = 0; i < n; i++)
        if (!removed[i]) { dist[i] = 0; q.push(i); }
    while (!q.empty()) {
        int u = q.front();
        q.pop();
        for (int v : adj[u])
            if (dist[v] == -1) { dist[v] = dist[u] + 1; q.push(v); }
    }
    return dist;
}
