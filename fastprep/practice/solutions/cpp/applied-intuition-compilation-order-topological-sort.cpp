// Kahn's topological sort with a min-heap so the lexicographically smallest ready module compiles next. O((V + E) log V).
vector<string> compilationOrder(vector<string>& modules, vector<vector<string>>& dependencies) {
    unordered_map<string, vector<string>> adj;
    unordered_map<string, int> indeg;
    for (const string& m : modules) { adj[m]; indeg[m]; }

    set<pair<string, string>> seen;
    for (auto& pair : dependencies) {
        const string &a = pair[0], &b = pair[1];      // a depends on b: edge b -> a
        if (!seen.insert({a, b}).second) continue;
        adj[b].push_back(a);
        adj[a];
        indeg[b];
        indeg[a]++;
    }

    priority_queue<string, vector<string>, greater<string>> heap;
    for (auto& [m, d] : indeg)
        if (d == 0) heap.push(m);
    vector<string> order;
    while (!heap.empty()) {
        string m = heap.top();
        heap.pop();
        order.push_back(m);
        for (const string& nxt : adj[m])
            if (--indeg[nxt] == 0) heap.push(nxt);
    }
    if (order.size() != indeg.size()) return {"IMPOSSIBLE"};
    return order;
}
