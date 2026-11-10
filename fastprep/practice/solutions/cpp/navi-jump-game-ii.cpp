// BFS by layers over a range: track the furthest reach of the current jump window. O(n).
int jump(vector<int>& nums) {
    int n = nums.size(), jumps = 0;
    long long end = 0, far = 0;
    for (int i = 0; i < n - 1; i++) {
        far = max(far, (long long)i + nums[i]);
        if (i == end) {
            jumps++;
            end = far;
            if (end >= n - 1) break;
        }
    }
    return jumps;
}
