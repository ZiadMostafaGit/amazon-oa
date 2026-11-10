// BFS from the source; the level at which the target is first reached is the shortest path length. O(n + m).
int shortestPathLength(int n, vector<vector<int>>& edges, int source, int target) {
    if (source == target) return 0;
    vector<vector<int>> adj(n);
    for (auto& e : edges) {
        adj[e[0]].push_back(e[1]);
        adj[e[1]].push_back(e[0]);
    }
    vector<int> dist(n, -1);
    dist[source] = 0;
    queue<int> q;
    q.push(source);
    while (!q.empty()) {
        int u = q.front();
        q.pop();
        for (int w : adj[u]) {
            if (dist[w] != -1) continue;
            dist[w] = dist[u] + 1;
            if (w == target) return dist[w];
            q.push(w);
        }
    }
    return -1;
}
