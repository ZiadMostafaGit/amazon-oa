// 0-1 BFS: leaving a broken country costs one repair, leaving a working one is free. O(n + m).
int minTeleporterRepairs(int n, vector<vector<int>>& connections, vector<int>& broken, int source, int destination) {
    if (source == destination) return 0;
    vector<int> isBroken(n, 0);
    for (int b : broken) isBroken[b] = 1;
    vector<vector<int>> adj(n);
    for (auto& c : connections) adj[c[0]].push_back(c[1]);
    const int INF = INT_MAX;
    vector<int> dist(n, INF);
    dist[source] = 0;
    deque<int> dq{source};
    while (!dq.empty()) {
        int u = dq.front();
        dq.pop_front();
        int w = isBroken[u];
        for (int v : adj[u]) {
            int nd = dist[u] + w;
            if (nd < dist[v]) {
                dist[v] = nd;
                if (w == 0) dq.push_front(v);
                else dq.push_back(v);
            }
        }
    }
    return dist[destination] < INF ? dist[destination] : -1;
}
