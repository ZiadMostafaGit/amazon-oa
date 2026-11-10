// Dijkstra over states (node, discounts used); each edge is relaxed at full price and, if a coupon is left, at half price. O((V k + E k) log(V k)).
long long minimumPathWithDiscounts(int n, vector<vector<int>>& edges, int discounts) {
    vector<vector<pair<int, int>>> adj(n);
    for (auto& e : edges) {
        adj[e[0]].push_back({e[1], e[2]});
        adj[e[1]].push_back({e[0], e[2]});
    }
    const long long INF = LLONG_MAX;
    vector<vector<long long>> dist(n, vector<long long>(discounts + 1, INF));
    dist[0][0] = 0;
    priority_queue<tuple<long long, int, int>, vector<tuple<long long, int, int>>, greater<>> pq;   // (cost, node, used)
    pq.push({0, 0, 0});
    while (!pq.empty()) {
        auto [d, u, k] = pq.top();
        pq.pop();
        if (d > dist[u][k]) continue;
        if (u == n - 1) return d;
        for (auto [v, w] : adj[u]) {
            long long nd = d + w;
            if (nd < dist[v][k]) {
                dist[v][k] = nd;
                pq.push({nd, v, k});
            }
            if (k < discounts) {
                long long nd2 = d + w / 2;
                if (nd2 < dist[v][k + 1]) {
                    dist[v][k + 1] = nd2;
                    pq.push({nd2, v, k + 1});
                }
            }
        }
    }
    long long best = *min_element(dist[n - 1].begin(), dist[n - 1].end());
    return best == INF ? -1 : best;
}
