// DP over prefixes: reachable[i] when s[0..i) splits into dictionary words; only distinct word lengths are tried. O(n * L * k).
bool wordBreak(string& s, vector<string>& dictionary) {
    int n = s.size();
    if (n == 0) return true;
    unordered_set<string> words(dictionary.begin(), dictionary.end());
    set<int> lengthSet;
    for (const string& w : words)
        if (!w.empty() && (int)w.size() <= n) lengthSet.insert(w.size());
    if (lengthSet.empty()) return false;
    vector<bool> reachable(n + 1, false);
    reachable[0] = true;
    for (int i = 1; i <= n; i++) {
        for (int L : lengthSet) {
            if (L > i) break;
            if (reachable[i - L] && words.count(s.substr(i - L, L))) {
                reachable[i] = true;
                break;
            }
        }
    }
    return reachable[n];
}
