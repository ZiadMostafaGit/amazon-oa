// Gauss sum: with n = len + 1, the missing value is n(n+1)/2 - sum(nums). O(n).
int findMissingNumber(vector<int>& nums) {
    long long n = nums.size() + 1;
    long long sum = accumulate(nums.begin(), nums.end(), 0LL);
    return n * (n + 1) / 2 - sum;
}
