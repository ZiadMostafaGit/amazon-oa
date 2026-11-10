// Kahn's algorithm layer by layer: each stage is every step whose precursors are all done, sorted. O((V + E) log V).
vector<vector<string>> createWorkflowStages(vector<vector<string>>& precursorSteps) {
    map<string, set<string>> adj;                     // duplicate edges collapse in the set
    map<string, int> indeg;
    for (auto& p : precursorSteps) {
        const string &before = p[0], &after = p[1];
        adj[after];
        indeg[before];
        indeg[after];
        if (adj[before].insert(after).second) indeg[after]++;
    }
    vector<vector<string>> stages;
    vector<string> layer;
    for (auto& [s, d] : indeg)
        if (d == 0) layer.push_back(s);              // map iteration is already sorted
    while (!layer.empty()) {
        stages.push_back(layer);
        vector<string> nxt;
        for (const string& u : layer)
            for (const string& v : adj[u])
                if (--indeg[v] == 0) nxt.push_back(v);
        sort(nxt.begin(), nxt.end());
        layer = move(nxt);
    }
    return stages;
}
