// Dijkstra over states (city, cheapest price seen so far): with an unlimited tank each road is paid at that cheapest price. O(E * P log(V * P)).
long long minFuelCost(int n, vector<vector<int>>& roads, vector<int>& fuelPrices, int start, int destination) {
    if (start == destination) return 0;
    vector<vector<pair<int, int>>> adj(n);
    for (auto& r : roads) {
        adj[r[0]].push_back({r[1], r[2]});
        adj[r[1]].push_back({r[0], r[2]});
    }
    vector<int> prices(fuelPrices.begin(), fuelPrices.end());   // distinct prices, compressed to indices
    sort(prices.begin(), prices.end());
    prices.erase(unique(prices.begin(), prices.end()), prices.end());
    auto pidx = [&](int p) { return int(lower_bound(prices.begin(), prices.end(), p) - prices.begin()); };
    int m = prices.size();

    const long long INF = LLONG_MAX;
    vector<vector<long long>> dist(n, vector<long long>(m, INF));
    int s0 = pidx(fuelPrices[start]);
    dist[start][s0] = 0;
    priority_queue<tuple<long long, int, int>, vector<tuple<long long, int, int>>, greater<>> pq;
    pq.push({0, start, s0});
    while (!pq.empty()) {
        auto [cost, u, pi] = pq.top();
        pq.pop();
        if (cost > dist[u][pi]) continue;
        if (u == destination) return cost;
        long long price = prices[pi];
        for (auto [v, d] : adj[u]) {
            int npi = min(pidx(fuelPrices[v]), pi);
            long long nc = cost + d * price;
            if (nc < dist[v][npi]) {
                dist[v][npi] = nc;
                pq.push({nc, v, npi});
            }
        }
    }
    return -1;
}
