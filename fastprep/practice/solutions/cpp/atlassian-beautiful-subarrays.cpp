// Prefix counts of odd elements plus a hash map of prefix frequencies: a subarray has k odds when odds - earlier == k. O(n).
long long beautifulSubarrays(vector<int>& nums, int k) {
    unordered_map<long long, long long> freq{{0, 1}};
    long long total = 0, odds = 0;
    for (int v : nums) {
        if (v & 1) odds++;
        auto it = freq.find(odds - k);
        if (it != freq.end()) total += it->second;
        freq[odds]++;
    }
    return total;
}
