// Contribution: arr[i] is the minimum of (i - left) * (right - i) subarrays, with a strict bound on one side so ties count once. O(n).
int sumSubarrayMins(vector<int>& arr) {
    const long long MOD = 1000000007;
    int n = arr.size();
    vector<int> left(n, -1);    // previous index with value < arr[i]
    vector<int> right(n, n);    // next index with value <= arr[i]
    vector<int> stack;
    for (int i = 0; i < n; i++) {
        while (!stack.empty() && arr[stack.back()] >= arr[i]) {
            right[stack.back()] = i;
            stack.pop_back();
        }
        left[i] = stack.empty() ? -1 : stack.back();
        stack.push_back(i);
    }
    long long total = 0;
    for (int i = 0; i < n; i++) {
        __int128 term = (__int128)arr[i] * (i - left[i]) * (right[i] - i);
        total = (total + (long long)(term % MOD)) % MOD;
    }
    return (total + MOD) % MOD;
}
