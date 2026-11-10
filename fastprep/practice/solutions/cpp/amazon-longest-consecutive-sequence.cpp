// Hash set; expand a run only from values that start one (v-1 absent). O(n).
int solve(vector<int>& nums) {
    unordered_set<long long> seen(nums.begin(), nums.end());
    int best = 0;
    for (long long v : seen) {
        if (seen.count(v - 1)) continue;
        int length = 1;
        while (seen.count(v + length)) length++;
        best = max(best, length);
    }
    return best;
}
