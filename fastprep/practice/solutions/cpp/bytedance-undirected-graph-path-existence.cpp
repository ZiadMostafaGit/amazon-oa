// Union-find with path compression and union by size; a path exists iff source and destination share a root. O(m α(n)).
bool validPath(int n, vector<vector<int>>& edges, int source, int destination) {
    vector<int> parent(n), size(n, 1);
    iota(parent.begin(), parent.end(), 0);
    function<int(int)> find = [&](int x) { return parent[x] == x ? x : parent[x] = find(parent[x]); };
    auto at = [n](int x) { return x < 0 ? x + n : x; };   // a negative id counts from the end, as in the reference
    for (auto& e : edges) {
        int ru = find(at(e[0])), rv = find(at(e[1]));
        if (ru == rv) continue;
        if (size[ru] < size[rv]) swap(ru, rv);
        parent[rv] = ru;
        size[ru] += size[rv];
    }
    return find(at(source)) == find(at(destination));
}
