// 0-1 BFS: following an arrow costs 0, walking it backwards costs 1 violation. O(n + m).
int minimumDirectionViolations(int n, vector<vector<int>>& edges, int start, int end) {
    vector<vector<pair<int, int>>> adj(n);
    for (auto& e : edges) {
        adj[e[0]].push_back({e[1], 0});               // along the arrow: free
        adj[e[1]].push_back({e[0], 1});               // against the arrow: one violation
    }
    const int INF = INT_MAX;
    vector<int> dist(n, INF);
    dist[start] = 0;
    deque<int> dq{start};
    while (!dq.empty()) {
        int u = dq.front();
        dq.pop_front();
        for (auto [v, w] : adj[u]) {
            int nd = dist[u] + w;
            if (nd < dist[v]) {
                dist[v] = nd;
                if (w == 0) dq.push_front(v);
                else dq.push_back(v);
            }
        }
    }
    return dist[end] < INF ? dist[end] : -1;
}
