// Backtracking vertex by vertex; new colors are interchangeable, so only one unused color is ever tried. O(m^n) worst case.
bool canColor(int n, vector<vector<int>>& edges, int m) {
    vector<set<int>> adj(n);
    for (auto& e : edges) {
        int u = e[0], v = e[1];
        if (u == v) return false;
        adj[u].insert(v);
        adj[v].insert(u);
    }
    vector<int> color(n, -1);

    function<bool(int, int)> bt = [&](int u, int used) -> bool {
        if (u == n) return true;
        for (int c = 0; c < min(m, used + 1); c++) {
            bool ok = true;
            for (int w : adj[u])
                if (color[w] == c) { ok = false; break; }
            if (!ok) continue;
            color[u] = c;
            if (bt(u + 1, max(used, c + 1))) return true;
            color[u] = -1;
        }
        return false;
    };

    return bt(0, 0);
}
