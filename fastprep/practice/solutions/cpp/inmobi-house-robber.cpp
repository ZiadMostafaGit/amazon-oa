// Linear DP with two rolling states: best total if we take / skip the current house. O(n).
int rob(vector<int>& nums) {
    int take = 0, skip = 0;
    for (int value : nums) {
        int newTake = skip + value;
        skip = max(skip, take);
        take = newTake;
    }
    return max(take, skip);
}
