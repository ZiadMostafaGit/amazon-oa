// Reachable subset sums up to total/2; the best split puts one group as close to total/2 from below as possible. O(n * total).
int minimumDifference(vector<int>& nums) {
    int total = accumulate(nums.begin(), nums.end(), 0);
    int half = total / 2;
    vector<char> reach(half + 1, 0);
    reach[0] = 1;
    for (int v : nums)
        for (int s = half; s >= v; s--)
            if (reach[s - v]) reach[s] = 1;
    int s = half;
    while (!reach[s]) s--;  // largest reachable sum <= total/2
    return total - 2 * s;
}
