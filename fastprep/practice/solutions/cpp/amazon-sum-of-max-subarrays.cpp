// Contribution: arr[i] is the max of every [l, r] with L < l <= i <= r < R (L: previous >=, R: next >); add arr[i] times their total length. O(n).
long long sumOfMaxOfSubarrays(vector<int>& arr) {
    int n = arr.size();
    vector<int> left(n, -1), right(n, n), stack;
    for (int i = 0; i < n; i++) {
        while (!stack.empty() && arr[stack.back()] < arr[i]) {
            right[stack.back()] = i;
            stack.pop_back();
        }
        left[i] = stack.empty() ? -1 : stack.back();
        stack.push_back(i);
    }
    __int128 total = 0;
    for (int i = 0; i < n; i++) {
        long long a = i - left[i], b = right[i] - i;
        // sum over p in [0, a), q in [0, b) of (p + q + 1)
        __int128 lengths = (__int128)b * a * (a - 1) / 2 + (__int128)a * b * (b - 1) / 2 + (__int128)a * b;
        total += lengths * arr[i];
    }
    return (long long)total;
}
