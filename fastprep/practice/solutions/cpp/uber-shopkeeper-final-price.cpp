// Monotonic stack: each item's discount is the first later price <= it; items never discounted sell at full price. O(n).
vector<string> finalPrice(vector<int>& prices) {
    int n = prices.size();
    vector<int> disc(n, 0), stack;   // stack: indices waiting for their discount
    vector<bool> has(n, false);
    for (int i = 0; i < n; i++) {
        while (!stack.empty() && prices[stack.back()] >= prices[i]) {
            disc[stack.back()] = prices[i];
            has[stack.back()] = true;
            stack.pop_back();
        }
        stack.push_back(i);
    }
    long long total = 0;
    string full;
    for (int i = 0; i < n; i++) {
        total += prices[i] - disc[i];
        if (!has[i]) full += (full.empty() ? "" : " ") + to_string(i);
    }
    return {to_string(total), full};
}
