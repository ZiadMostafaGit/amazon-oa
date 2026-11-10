// Two-pointer merge from the back of nums1, so nothing is overwritten before it is read. O(m + n).
vector<int> mergeSortedArray(vector<int>& nums1, int m, vector<int>& nums2, int n) {
    int size = nums1.size();
    int i = m - 1, j = n - 1, k = m + n - 1;
    while (j >= 0) {
        int& slot = nums1[k < 0 ? k + size : k];  // k < 0 only for invalid m; wraps like Python
        if (i >= 0 && nums1[i] > nums2[j]) slot = nums1[i--];
        else slot = nums2[j--];
        k--;
    }
    return nums1;
}
