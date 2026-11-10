// Sort the friendship logs by time and union users; the time the group count reaches one is the answer. O(m log m).
int earliestFullConnection(vector<string>& users, vector<string>& logs) {
    unordered_map<string, string> parent;
    unordered_map<string, int> size;
    for (const string& u : users) { parent[u] = u; size[u] = 1; }
    int groups = parent.size();
    auto find = [&](string x) {
        string root = x;
        while (parent[root] != root) root = parent[root];
        while (parent[x] != root) { string next = parent[x]; parent[x] = root; x = next; }
        return root;
    };

    vector<tuple<long long, string, string>> entries;
    for (const string& line : logs) {
        istringstream in(line);
        long long t;
        string a, b;
        in >> t >> a >> b;
        entries.emplace_back(t, a, b);
    }
    stable_sort(entries.begin(), entries.end(), [](const auto& x, const auto& y) { return get<0>(x) < get<0>(y); });
    for (auto& [t, a, b] : entries) {
        string ra = find(a), rb = find(b);
        if (ra == rb) continue;
        if (size[ra] < size[rb]) swap(ra, rb);
        parent[rb] = ra;
        size[ra] += size[rb];
        if (--groups == 1) return (int)t;
    }
    return -1;
}
