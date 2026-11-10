// Bellman-Ford for exactly k+1 rounds, each relaxing from the previous round's distances so a path gains at most one edge per round. O(k * m).
int findCheapestPrice(int n, vector<vector<int>>& flights, int src, int dst, int k) {
    if (src < 0) src += n;                            // negative ids count from the end, as in the reference
    if (dst < 0) dst += n;
    const long long INF = LLONG_MAX;
    vector<long long> dist(n, INF);
    dist[src] = 0;
    for (int round = 0; round <= k; round++) {
        vector<long long> prev = dist;
        for (auto& f : flights) {
            int u = f[0], v = f[1], w = f[2];
            if (prev[u] != INF && prev[u] + w < dist[v]) dist[v] = prev[u] + w;
        }
    }
    return dist[dst] == INF ? -1 : (int)dist[dst];
}
