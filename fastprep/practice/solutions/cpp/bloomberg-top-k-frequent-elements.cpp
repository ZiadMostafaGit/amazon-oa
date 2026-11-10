// Frequency map, then buckets indexed by frequency; read buckets from high to low (smaller value first on ties). O(n log n).
vector<int> topKFrequent(vector<int>& nums, int k) {
    unordered_map<int, int> freq;
    for (int x : nums) freq[x]++;
    int n = nums.size();
    vector<vector<int>> buckets(n + 1);
    for (auto& [value, f] : freq) buckets[f].push_back(value);
    vector<int> out;
    for (int f = n; f >= 1; f--) {
        sort(buckets[f].begin(), buckets[f].end());
        for (int value : buckets[f]) {
            out.push_back(value);
            if ((int)out.size() == k) return out;
        }
    }
    return out;
}
