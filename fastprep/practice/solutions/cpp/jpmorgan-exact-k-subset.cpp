// Knapsack in two dimensions: reach[j] = sums of some j chosen positions; sweep j downward so each position is used once.
bool hasKSubsetSum(vector<int>& nums, int k, int target) {
    if (k < 0) return false;
    vector<unordered_set<long long>> reach(k + 1);
    reach[0].insert(0);
    for (int v : nums)
        for (int j = k; j >= 1; j--)
            for (long long s : reach[j - 1]) reach[j].insert(s + v);
    return reach[k].count(target) > 0;
}
