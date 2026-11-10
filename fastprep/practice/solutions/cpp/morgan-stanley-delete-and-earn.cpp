// Bucket the values: points[v] = v * count(v); then it is house robber over v = 0..max. O(n + max).
int deleteAndEarn(vector<int>& nums) {
    if (nums.empty()) return 0;
    vector<long long> points(*max_element(nums.begin(), nums.end()) + 1, 0);
    for (int x : nums) points[x] += x;
    long long take = 0, skip = 0;
    for (long long p : points) {
        long long newTake = skip + p;
        skip = max(skip, take);
        take = newTake;
    }
    return max(take, skip);
}
