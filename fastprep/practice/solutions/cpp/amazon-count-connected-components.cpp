// Flood fill each unseen vertex with an iterative DFS; each fill is one component. O(n + m).
int countConnectedComponents(int n, vector<vector<int>>& edges) {
    n = max(n, 0);
    vector<vector<int>> adj(n);
    for (auto& e : edges) {
        adj[e[0]].push_back(e[1]);
        adj[e[1]].push_back(e[0]);
    }
    vector<bool> seen(n, false);
    int components = 0;
    for (int s = 0; s < n; s++) {
        if (seen[s]) continue;
        components++;
        seen[s] = true;
        vector<int> stack{s};
        while (!stack.empty()) {
            int u = stack.back();
            stack.pop_back();
            for (int v : adj[u])
                if (!seen[v]) { seen[v] = true; stack.push_back(v); }
        }
    }
    return components;
}

// the bank renamed the entry point
int solve(int n, vector<vector<int>>& edges) { return countConnectedComponents(n, edges); }
