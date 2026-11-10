// Monotonic decreasing stack of (price, span): a new price absorbs the spans of every price <= it. O(n).
vector<int> calculateStockSpans(vector<int>& prices) {
    vector<pair<int, int>> stack;   // (price, span)
    vector<int> res;
    for (int p : prices) {
        int span = 1;
        while (!stack.empty() && stack.back().first <= p) {
            span += stack.back().second;
            stack.pop_back();
        }
        stack.push_back({p, span});
        res.push_back(span);
    }
    return res;
}
