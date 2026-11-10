// Union-find over land cells added one at a time: each new cell is an island, minus one per distinct neighbouring island it merges. O(k α(k)).
vector<int> numIslands2(int rows, int cols, vector<vector<int>>& positions) {
    unordered_map<long long, long long> parent;
    unordered_map<long long, int> rank;
    auto find = [&](long long x) {
        long long root = x;
        while (parent[root] != root) root = parent[root];
        while (parent[x] != root) { long long next = parent[x]; parent[x] = root; x = next; }
        return root;
    };
    const int DR[] = {1, -1, 0, 0}, DC[] = {0, 0, 1, -1};
    int count = 0;
    vector<int> res;
    for (auto& p : positions) {
        int r = p[0], c = p[1];
        long long idx = (long long)r * cols + c;
        if (parent.count(idx)) { res.push_back(count); continue; }
        parent[idx] = idx;
        rank[idx] = 0;
        count++;
        for (int d = 0; d < 4; d++) {
            int nr = r + DR[d], nc = c + DC[d];
            if (nr < 0 || nr >= rows || nc < 0 || nc >= cols) continue;
            long long nidx = (long long)nr * cols + nc;
            if (!parent.count(nidx)) continue;
            long long a = find(idx), b = find(nidx);
            if (a == b) continue;
            if (rank[a] < rank[b]) swap(a, b);
            parent[b] = a;
            if (rank[a] == rank[b]) rank[a]++;
            count--;
        }
        res.push_back(count);
    }
    return res;
}
