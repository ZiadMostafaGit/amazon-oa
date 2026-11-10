// Two boundary searches: first index >= target and first index > target. O(log n).
vector<int> findFirstAndLastOccurrence(vector<int>& nums, int target) {
    int left = lower_bound(nums.begin(), nums.end(), target) - nums.begin();
    if (left == (int)nums.size() || nums[left] != target) return {-1, -1};
    int right = (upper_bound(nums.begin(), nums.end(), target) - nums.begin()) - 1;
    return {left, right};
}
