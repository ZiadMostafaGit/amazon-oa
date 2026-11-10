// Monotonic increasing stack scanned right to left gives each next strictly smaller value. O(n).
vector<int> nextSmallerPrices(vector<int>& prices) {
    int n = prices.size();
    vector<int> res(n, -1), stack;
    for (int i = n - 1; i >= 0; i--) {
        while (!stack.empty() && stack.back() >= prices[i]) stack.pop_back();
        if (!stack.empty()) res[i] = stack.back();
        stack.push_back(prices[i]);
    }
    return res;
}
