// Monotonic stacks: count subarrays whose max sits at the left end, plus at the right end, minus those with the max at both ends. O(n).
long long countMaximumProfitableGroups(vector<int>& stockPrice) {
    int n = stockPrice.size();
    if (n == 0) return 0;

    // for each l, r can run up to (next strictly greater index) - 1
    vector<int> nextGreater(n, n), stack;
    for (int i = 0; i < n; i++) {
        while (!stack.empty() && stockPrice[stack.back()] < stockPrice[i]) {
            nextGreater[stack.back()] = i;
            stack.pop_back();
        }
        stack.push_back(i);
    }
    long long totalLeft = 0;
    for (int l = 0; l < n; l++) totalLeft += nextGreater[l] - l;

    // for each r, l can run down to (previous strictly greater index) + 1
    vector<int> prevGreater(n, -1);
    stack.clear();
    for (int i = n - 1; i >= 0; i--) {
        while (!stack.empty() && stockPrice[stack.back()] < stockPrice[i]) {
            prevGreater[stack.back()] = i;
            stack.pop_back();
        }
        stack.push_back(i);
    }
    long long totalRight = 0;
    for (int r = 0; r < n; r++) totalRight += r - prevGreater[r];

    // subarrays whose two ends both equal the maximum were counted twice
    long long both = n;   // every single-element subarray
    vector<pair<int, long long>> runs;   // (value, visible indices with that value)
    for (int x : stockPrice) {
        while (!runs.empty() && runs.back().first < x) runs.pop_back();
        if (!runs.empty() && runs.back().first == x) {
            both += runs.back().second;
            runs.back().second++;
        } else {
            runs.push_back({x, 1});
        }
    }
    return totalLeft + totalRight - both;
}
