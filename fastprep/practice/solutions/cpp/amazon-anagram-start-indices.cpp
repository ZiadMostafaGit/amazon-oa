// Fixed-size sliding window over letter counts; record the start whenever the window's counts equal p's. O(26 * n).
vector<int> solve(string& s, string& p) {
    int n = s.size(), m = p.size();
    if (m == 0 || m > n) return {};
    array<int, 26> need{}, window{};
    for (char ch : p) need[ch - 'a']++;
    vector<int> res;
    for (int i = 0; i < n; i++) {
        window[s[i] - 'a']++;
        if (i >= m) window[s[i - m] - 'a']--;
        if (i >= m - 1 && window == need) res.push_back(i - m + 1);
    }
    return res;
}
