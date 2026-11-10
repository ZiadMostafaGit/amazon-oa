// Greedy with a min-heap: m times, buy the cheapest next unit a[i] + count[i] * b[i]. O((n + m) log n).
int getMinimumCost(vector<int>& a, vector<int>& b, int m) {
    using Item = pair<long long, int>;   // (cost of the next unit, index)
    priority_queue<Item, vector<Item>, greater<Item>> heap;
    for (int i = 0; i < (int)a.size(); i++) heap.push({a[i], i});
    long long total = 0;
    for (int k = 0; k < m; k++) {
        auto [cost, i] = heap.top();
        heap.pop();
        total += cost;
        heap.push({cost + b[i], i});
    }
    return total;
}
