// A prefix with counts c = g*v (g = gcd, v primitive) splits into k equal parts iff the prefixes
// with counts s*v, 2s*v, ..., g*v (s = g/k) all occurred; reach[v][s] tracks that chain. O(n * (26 + d(n))).
vector<int> maximumEqualParts(string& packages) {
    int n = packages.size();
    vector<vector<int>> divs(n + 1);
    for (int d = 1; d <= n; d++)
        for (int m = d; m <= n; m += d) divs[m].push_back(d);

    vector<int> counts(26, 0);
    map<vector<int>, unordered_map<int, int>> reach;
    vector<int> res;
    for (char ch : packages) {
        counts[((ch - 'A') % 26 + 26) % 26]++;  // letters 'A'..'Z' (wraps like the Python reference otherwise)
        int g = 0;
        for (int c : counts)
            if (c) g = __gcd(g, c);
        vector<int> key(26);
        for (int i = 0; i < 26; i++) key[i] = counts[i] / g;
        auto& r = reach[key];
        int best = 1;
        for (int s : divs[g]) {  // ascending, so the first full chain gives the most parts
            int q = g / s;
            auto it = r.find(s);
            int have = it == r.end() ? 0 : it->second;
            if (have == q - 1) {
                r[s] = q;
                if (best == 1) best = q;
            }
        }
        res.push_back(best);
    }
    return res;
}
