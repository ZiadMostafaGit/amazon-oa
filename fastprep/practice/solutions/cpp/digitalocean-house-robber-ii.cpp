// The first and last houses touch, so run linear house robber twice: without the last, then without the first. O(n).
static int robLine(const vector<int>& vals, int from, int to) {
    int take = 0, skip = 0;
    for (int i = from; i < to; i++) {
        int newTake = skip + vals[i];
        skip = max(skip, take);
        take = newTake;
    }
    return max(take, skip);
}

int robCircular(vector<int>& nums) {
    int n = nums.size();
    if (n == 0) return 0;
    if (n == 1) return max(0, nums[0]);
    return max(robLine(nums, 0, n - 1), robLine(nums, 1, n));
}
