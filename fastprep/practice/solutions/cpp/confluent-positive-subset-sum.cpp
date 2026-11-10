// Subset-sum DP: reach[s] says sum s is reachable; sweep downward so each number is used once. O(n * target).
bool canReachTarget(vector<int>& nums, int target) {
    if (target <= 0) return target == 0;
    vector<char> reach(target + 1, 0);
    reach[0] = 1;
    for (int v : nums) {
        if (v > target || v <= 0) continue;
        for (int s = target; s >= v; s--)
            if (reach[s - v]) reach[s] = 1;
        if (reach[target]) return true;
    }
    return reach[target];
}
