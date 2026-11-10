// Lower bound: the first index with nums[i] >= target, then check it is the target. O(log n).
int firstTargetIndex(vector<int>& nums, int target) {
    int lo = 0, hi = nums.size();
    while (lo < hi) {
        int mid = lo + (hi - lo) / 2;
        if (nums[mid] >= target) hi = mid;
        else lo = mid + 1;
    }
    return lo < (int)nums.size() && nums[lo] == target ? lo : -1;
}
