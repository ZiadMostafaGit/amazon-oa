// Patience-sorting LIS where each index offers two values; both are placed against the tails from before this index. O(n log n).
int longestChosenSubsequence(vector<int>& first, vector<int>& second) {
    vector<int> tails;  // tails[k] = smallest last value of a strictly increasing run of length k+1
    int n = min(first.size(), second.size());
    for (int i = 0; i < n; i++) {
        vector<int> options = {first[i]};
        if (second[i] != first[i]) options.push_back(second[i]);
        vector<pair<int, int>> updates;
        for (int v : options)
            updates.push_back({int(lower_bound(tails.begin(), tails.end(), v) - tails.begin()), v});
        for (auto [p, v] : updates) {
            if (p == (int)tails.size()) tails.push_back(v);
            else if (v < tails[p]) tails[p] = v;
        }
    }
    return tails.size();
}
