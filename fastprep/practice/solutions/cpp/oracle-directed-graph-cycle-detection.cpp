// Iterative DFS with three colours; reaching a node still on the current path means a cycle. O(n + m).
bool hasDirectedCycle(int n, vector<vector<int>>& edges) {
    vector<vector<int>> adj(n);
    auto idx = [n](int x) { return x < 0 ? x + n : x; };   // a negative id counts from the end, as in the reference
    for (auto& e : edges) adj[idx(e[0])].push_back(idx(e[1]));
    vector<int> color(n, 0);                          // 0 = unvisited, 1 = on the current path, 2 = finished
    for (int s = 0; s < n; s++) {
        if (color[s]) continue;
        color[s] = 1;
        vector<pair<int, size_t>> stack{{s, 0}};      // (node, next edge index)
        while (!stack.empty()) {
            auto& [u, i] = stack.back();
            if (i < adj[u].size()) {
                int v = adj[u][i++];
                if (color[v] == 1) return true;
                if (color[v] == 0) {
                    color[v] = 1;
                    stack.push_back({v, 0});
                }
            } else {
                color[u] = 2;
                stack.pop_back();
            }
        }
    }
    return false;
}
