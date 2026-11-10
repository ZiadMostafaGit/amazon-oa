// Dijkstra on a max-heap, multiplying success probabilities along edges (they only shrink, so greedy works). O(E log V).
double maxProbability(int n, vector<vector<int>>& edges, vector<double>& probabilities, int start, int end) {
    if (start == end) return 1.0;
    vector<vector<pair<int, double>>> adj(n);
    for (size_t i = 0; i < min(edges.size(), probabilities.size()); i++) {
        adj[edges[i][0]].push_back({edges[i][1], probabilities[i]});
        adj[edges[i][1]].push_back({edges[i][0], probabilities[i]});
    }
    vector<double> best(n, 0.0);
    best[start] = 1.0;
    priority_queue<pair<double, int>> heap;           // max-heap on probability
    heap.push({1.0, start});
    while (!heap.empty()) {
        auto [p, u] = heap.top();
        heap.pop();
        if (p < best[u]) continue;
        if (u == end) return p;
        for (auto [v, w] : adj[u]) {
            double np = p * w;
            if (np > best[v]) {
                best[v] = np;
                heap.push({np, v});
            }
        }
    }
    return 0.0;
}
