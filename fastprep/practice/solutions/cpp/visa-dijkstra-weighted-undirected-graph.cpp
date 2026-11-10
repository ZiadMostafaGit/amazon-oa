// Dijkstra with a binary heap over an adjacency list; -1 marks unreachable vertices. O((V + E) log V).
vector<long long> shortestUndirectedDistances(int vertexCount, vector<vector<int>>& edges, int source) {
    if (source < 0) source += vertexCount;            // a negative id counts from the end, as in the reference
    vector<vector<pair<int, int>>> adj(vertexCount);
    for (auto& e : edges) {
        adj[e[0]].push_back({e[1], e[2]});
        if (e[0] != e[1]) adj[e[1]].push_back({e[0], e[2]});
    }
    const long long INF = LLONG_MAX;
    vector<long long> dist(vertexCount, INF);
    dist[source] = 0;
    priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> heap;
    heap.push({0, source});
    while (!heap.empty()) {
        auto [d, node] = heap.top();
        heap.pop();
        if (d > dist[node]) continue;                 // stale entry
        for (auto [nxt, w] : adj[node]) {
            long long nd = d + w;
            if (nd < dist[nxt]) {
                dist[nxt] = nd;
                heap.push({nd, nxt});
            }
        }
    }
    for (long long& d : dist)
        if (d == INF) d = -1;
    return dist;
}
