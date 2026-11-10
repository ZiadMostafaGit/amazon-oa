// 0/1 knapsack on one row: sweep capacity downward so each item is used at most once. O(n * capacity).
int maximumKnapsackValue(vector<int>& weights, vector<int>& values, int capacity) {
    vector<int> best(capacity + 1, 0);  // best[c] = max value with total weight <= c
    int n = min(weights.size(), values.size());
    for (int i = 0; i < n; i++) {
        int w = weights[i], v = values[i];
        for (int c = capacity; c >= w; c--)
            best[c] = max(best[c], best[c - w] + v);
    }
    return best[capacity];
}
