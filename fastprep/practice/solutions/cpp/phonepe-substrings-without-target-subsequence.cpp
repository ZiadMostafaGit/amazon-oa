// For each right end r, f[j] = latest start l with target[0..j] a subsequence of s[l..r]; substrings ending at r that
// start after f[m-1] avoid the target. O(|s| * occurrences) time.
long long countValidSubstrings(string& s, string& target) {
    int m = target.size();
    unordered_map<char, vector<int>> pos;
    for (int j = 0; j < m; j++) pos[target[j]].push_back(j);
    for (auto& [c, js] : pos) reverse(js.begin(), js.end());  // larger j first so f[j-1] is still the old value
    vector<int> f(m, -1);
    long long total = 0;
    for (int r = 0; r < (int)s.size(); r++) {
        auto it = pos.find(s[r]);
        if (it != pos.end()) {
            for (int j : it->second) {
                if (j == 0) f[0] = r;
                else if (f[j - 1] > f[j]) f[j] = f[j - 1];
            }
        }
        int last = f[m - 1];
        total += last >= 0 ? r - last : r + 1;
    }
    return total;
}
