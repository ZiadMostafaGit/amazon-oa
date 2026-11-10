// Dijkstra from the capital, then in settle order each city ORs the city sets of its shortest-path parents (bitsets). O(E log V + E V / 64).
vector<int> countDeliveryPredecessors(int n, vector<vector<int>>& roads, int capital) {
    vector<vector<pair<int, int>>> adj(n + 1);
    for (auto& r : roads) {
        adj[r[0]].push_back({r[1], r[2]});
        adj[r[1]].push_back({r[0], r[2]});
    }
    const long long INF = LLONG_MAX;
    vector<long long> dist(n + 1, INF);
    dist[capital] = 0;
    priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> pq;
    pq.push({0, capital});
    vector<int> order;                                // cities in the order Dijkstra settles them
    vector<bool> done(n + 1, false);
    while (!pq.empty()) {
        auto [d, u] = pq.top();
        pq.pop();
        if (done[u]) continue;
        done[u] = true;
        order.push_back(u);
        for (auto [v, w] : adj[u])
            if (d + w < dist[v]) {
                dist[v] = d + w;
                pq.push({dist[v], v});
            }
    }

    // reach[v] = cities on some shortest route capital -> v (including v); n <= 1000
    vector<bitset<1001>> reach(n + 1);
    for (int u : order) {
        reach[u].set(u);
        for (auto [v, w] : adj[u])
            if (dist[v] != INF && dist[v] + w == dist[u]) reach[u] |= reach[v];
    }
    vector<int> ans;
    for (int i = 1; i <= n; i++) {
        bitset<1001> m = reach[i];
        m.reset(i);
        m.reset(capital);
        ans.push_back(m.count());
    }
    return ans;
}
