// Sliding window: longest substring containing at most max_flips maximal runs of zeros (prefix counts of run starts). O(n).
int getMaxConsecutiveON(string& machine_status, int max_flips) {
    const string& s = machine_status;
    int n = s.size();
    vector<int> pref(n + 1, 0);  // pref[i+1] counts zero-runs starting at or before i
    for (int i = 0; i < n; i++)
        pref[i + 1] = pref[i] + (s[i] == '0' && (i == 0 || s[i - 1] == '1'));
    auto groups = [&](int l, int r) {  // zero runs inside window [l, r]
        return pref[r + 1] - pref[l + 1] + (s[l] == '0');
    };
    int best = 0, l = 0;
    for (int r = 0; r < n; r++) {
        while (l <= r && groups(l, r) > max_flips) l++;
        best = max(best, r - l + 1);
    }
    return best;
}
