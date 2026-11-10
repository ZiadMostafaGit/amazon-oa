// Binary search on the offset nums[i] - nums[0] - i to find the first index past the gap. O(log n).
int firstMissingNumber(vector<int>& nums) {
    long long base = nums[0];
    int lo = 0, hi = (int)nums.size() - 1;
    // invariant: nums[lo] - base == lo (no gap before lo), nums[hi] - base > hi
    while (hi - lo > 1) {
        int mid = lo + (hi - lo) / 2;
        if (nums[mid] - base == mid) lo = mid;
        else hi = mid;
    }
    return nums[lo] + 1;
}
