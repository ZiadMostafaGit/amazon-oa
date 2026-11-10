// Prefix sums with a count map: each earlier prefix equal to s - k ends a subarray summing to k here. O(n).
int countSubarrays(vector<int>& nums, int k) {
    unordered_map<long long, int> seen{{0, 1}};
    long long s = 0;
    int count = 0;
    for (int v : nums) {
        s += v;
        auto it = seen.find(s - k);
        if (it != seen.end()) count += it->second;
        seen[s]++;
    }
    return count;
}
