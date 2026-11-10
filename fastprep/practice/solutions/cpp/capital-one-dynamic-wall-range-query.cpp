// Fenwick tree over wall indicators: build adds 1 at an index once; a range query asks whether the prefix-sum
// difference over [l, r] is positive. O((n + q) log n).
vector<string> solveOneDynamicWallRangeQuery(string& input) {
    vector<string> lines;
    {
        stringstream ss(input);
        string line;
        while (getline(ss, line, '\n')) lines.push_back(line);
    }
    size_t idx = 0;
    auto nextLine = [&]() -> string {
        while (idx < lines.size()) {
            string s = lines[idx++];
            size_t a = s.find_first_not_of(" \t\r\v\f");
            if (a == string::npos) continue;
            size_t b = s.find_last_not_of(" \t\r\v\f");
            return s.substr(a, b - a + 1);
        }
        return "";
    };

    string nTok = nextLine();
    if (nTok.empty()) return {};
    int n = stoi(nTok);
    string qTok = nextLine();
    int q = qTok.empty() ? 0 : stoi(qTok);

    vector<int> tree(n + 1, 0);
    vector<bool> built(n + 1, false);
    auto update = [&](int i) {
        for (i++; i <= n; i += i & -i) tree[i]++;
    };
    auto prefix = [&](int i) {  // sum of indices 0..i
        int s = 0;
        for (i++; i > 0; i -= i & -i) s += tree[i];
        return s;
    };

    vector<string> out;
    for (int k = 0; k < q; k++) {
        string line = nextLine();
        if (line.empty()) break;
        stringstream ls(line);
        string op;
        ls >> op;
        if (op == "build") {
            long long i;
            ls >> i;
            if (i >= 0 && i < n && !built[i]) {
                built[i] = true;
                update(i);
            }
        } else if (op == "query") {
            long long l, r;
            ls >> l >> r;
            if (l > r || l >= n) {
                out.push_back("0");
                continue;
            }
            r = min<long long>(r, n - 1);
            l = max<long long>(l, 0);
            int total = prefix(r) - (l > 0 ? prefix(l - 1) : 0);
            out.push_back(total > 0 ? "1" : "0");
        }
    }
    return out;
}
