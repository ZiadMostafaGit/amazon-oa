// Two-pointer in-place compaction over the sorted array, O(n) time, O(1) extra.
vector<int> deduplicateSortedArray(vector<int>& nums) {
    int write = 0;
    for (size_t i = 0; i < nums.size(); i++) {
        if (write == 0 || nums[i] != nums[write - 1]) nums[write++] = nums[i];
    }
    nums.resize(write);
    return nums;
}
