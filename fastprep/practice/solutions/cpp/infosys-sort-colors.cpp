// Counting sort: only three values, so count each, then overwrite the array in order. O(n), O(1) extra.
vector<int> sortColors(vector<int>& nums) {
    int count[3] = {0, 0, 0};
    for (int x : nums) count[(x % 3 + 3) % 3]++;  // x is 0, 1 or 2
    int i = 0;
    for (int color = 0; color < 3; color++)
        for (int c = 0; c < count[color]; c++) nums[i++] = color;
    return nums;
}
