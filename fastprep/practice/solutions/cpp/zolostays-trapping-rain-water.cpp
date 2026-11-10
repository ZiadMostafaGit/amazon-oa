// Two-pointer sweep tracking running left and right maxima; the lower side's max bounds its water. O(n).
int trap(vector<int>& height) {
    if (height.empty()) return 0;
    int lo = 0, hi = (int)height.size() - 1;
    int leftMax = height[lo], rightMax = height[hi];
    long long total = 0;
    while (lo < hi) {
        if (leftMax <= rightMax) {
            lo++;
            if (height[lo] > leftMax) leftMax = height[lo];
            else total += leftMax - height[lo];
        } else {
            hi--;
            if (height[hi] > rightMax) rightMax = height[hi];
            else total += rightMax - height[hi];
        }
    }
    return total;
}
