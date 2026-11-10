// Kahn's topological order; each job starts at the latest finish among its prerequisites. O(n + m).
vector<long long> earliestSchedule(vector<int>& durations, vector<vector<int>>& dependencies) {
    int n = durations.size();
    vector<vector<int>> adj(n);
    vector<int> indeg(n, 0);
    for (auto& d : dependencies) {
        adj[d[0]].push_back(d[1]);
        indeg[d[1]]++;
    }
    vector<long long> start(n, 0);
    queue<int> q;
    for (int i = 0; i < n; i++)
        if (indeg[i] == 0) q.push(i);
    while (!q.empty()) {
        int u = q.front();
        q.pop();
        long long finish = start[u] + durations[u];
        for (int v : adj[u]) {
            start[v] = max(start[v], finish);
            if (--indeg[v] == 0) q.push(v);
        }
    }
    vector<long long> out;
    for (int i = 0; i < n; i++) {
        out.push_back(start[i]);
        out.push_back(start[i] + durations[i]);
    }
    return out;
}
