// For each peak i, left[i] is the best non-decreasing sum ending at i; a monotonic stack finds the previous smaller cap j so left[i] = left[j] + h[i] * (i - j). Same from the right. O(n).
long long maximumSumOfHeights(vector<int>& maxHeights) {
    int n = maxHeights.size();
    vector<long long> left(n, 0), right(n, 0);
    vector<int> stack;
    for (int i = 0; i < n; i++) {
        while (!stack.empty() && maxHeights[stack.back()] > maxHeights[i]) stack.pop_back();
        int j = stack.empty() ? -1 : stack.back();
        left[i] = (j >= 0 ? left[j] : 0) + (long long)maxHeights[i] * (i - j);
        stack.push_back(i);
    }
    stack.clear();
    for (int i = n - 1; i >= 0; i--) {
        while (!stack.empty() && maxHeights[stack.back()] > maxHeights[i]) stack.pop_back();
        int j = stack.empty() ? n : stack.back();
        right[i] = (j < n ? right[j] : 0) + (long long)maxHeights[i] * (j - i);
        stack.push_back(i);
    }
    long long best = LLONG_MIN;
    for (int i = 0; i < n; i++) best = max(best, left[i] + right[i] - maxHeights[i]);
    return best;
}
