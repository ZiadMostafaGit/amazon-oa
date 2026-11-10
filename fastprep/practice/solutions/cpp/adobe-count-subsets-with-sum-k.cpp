// Count subsets with sum exactly k: ways[0] = 1 (empty subset); sweep sums downward so each element is used once. O(n * k).
long long countSubsetsWithSum(vector<int>& nums, int k) {
    vector<long long> ways(k + 1, 0);
    ways[0] = 1;
    for (int v : nums)
        for (int s = k; s >= v; s--)
            ways[s] += ways[s - v];
    return ways[k];
}
