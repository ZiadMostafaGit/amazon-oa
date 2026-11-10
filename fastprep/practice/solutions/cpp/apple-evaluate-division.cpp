// Weighted union-find: weight[x] = x / parent[x]; a query c / d is weight[c] / weight[d] when they share a root. O((E + Q) α(V)).
vector<double> calcEquation(vector<vector<string>>& equations, vector<double>& values, vector<vector<string>>& queries) {
    unordered_map<string, string> parent;
    unordered_map<string, double> weight;
    function<string(const string&)> find = [&](const string& x) -> string {
        if (parent[x] == x) return x;
        string p = parent[x];
        string root = find(p);
        weight[x] *= weight[p];                       // p now points at root, so x / root = (x / p) * (p / root)
        parent[x] = root;
        return root;
    };

    for (size_t i = 0; i < min(equations.size(), values.size()); i++) {
        const string &a = equations[i][0], &b = equations[i][1];
        for (const string& v : {a, b})
            if (!parent.count(v)) { parent[v] = v; weight[v] = 1.0; }
        string ra = find(a), rb = find(b);
        if (ra != rb) {
            // a = wa * ra, b = wb * rb, a / b = val  =>  ra / rb = val * wb / wa
            parent[ra] = rb;
            weight[ra] = values[i] * weight[b] / weight[a];
        }
    }

    vector<double> out;
    for (auto& q : queries) {
        const string &c = q[0], &d = q[1];
        if (!parent.count(c) || !parent.count(d)) { out.push_back(-1.0); continue; }
        out.push_back(find(c) == find(d) ? weight[c] / weight[d] : -1.0);
    }
    return out;
}
