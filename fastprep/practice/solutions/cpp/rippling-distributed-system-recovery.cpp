// BFS from the company node for hop counts, then sort the reached nodes by (distance, id). O(V + E + V log V).
vector<int> recoverNetwork(int networkNodes, vector<int>& networkFrom, vector<int>& networkTo, int company) {
    int N = networkNodes + 1;
    auto at = [N](int x) { return x < 0 ? x + N : x; };   // a negative id counts from the end, as in the reference
    vector<vector<int>> adj(N);
    for (size_t i = 0; i < min(networkFrom.size(), networkTo.size()); i++) {
        adj[at(networkFrom[i])].push_back(networkTo[i]);
        adj[at(networkTo[i])].push_back(networkFrom[i]);
    }
    vector<int> dist(N, -1), reached;
    dist[at(company)] = 0;
    queue<int> q;
    q.push(company);
    while (!q.empty()) {
        int u = q.front();
        q.pop();
        for (int v : adj[at(u)]) {
            if (dist[at(v)] != -1) continue;
            dist[at(v)] = dist[at(u)] + 1;
            reached.push_back(v);
            q.push(v);
        }
    }
    sort(reached.begin(), reached.end(), [&](int a, int b) {
        return make_pair(dist[at(a)], a) < make_pair(dist[at(b)], b);
    });
    return reached;
}
