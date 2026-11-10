// Two pointers on the sorted array: move lo up when the sum is small, hi down when it is large. O(n).
vector<int> twoSumSorted(vector<int>& nums, int target) {
    int lo = 0, hi = (int)nums.size() - 1;
    while (lo < hi) {
        long long s = (long long)nums[lo] + nums[hi];
        if (s == target) return {lo + 1, hi + 1};
        if (s < target) lo++;
        else hi--;
    }
    return {};
}
