// Dependency knapsack on the preorder: at position i either select node i (continue at i + 1) or skip it, which
// forbids its whole subtree (jump to i + size). dp[i][c] = best value from positions i.. with budget c. O(n * capacity).
int maximizeDependentValue(vector<int>& parent, vector<int>& cost, vector<int>& value, int capacity) {
    int n = parent.size();
    vector<vector<int>> children(n);
    int root = 0;
    for (int i = 0; i < n; i++) {
        if (parent[i] == -1) root = i;
        else children[parent[i]].push_back(i);
    }
    vector<int> order, stack = {root};
    while (!stack.empty() && n > 0) {
        int v = stack.back();
        stack.pop_back();
        order.push_back(v);
        for (auto it = children[v].rbegin(); it != children[v].rend(); ++it) stack.push_back(*it);
    }
    vector<int> size(n, 1);
    for (int k = (int)order.size() - 1; k >= 0; k--)
        for (int ch : children[order[k]]) size[order[k]] += size[ch];

    vector<vector<long long>> dp(n + 1, vector<long long>(capacity + 1, 0));
    for (int i = n - 1; i >= 0; i--) {
        int v = order[i];
        const vector<long long>& skip = dp[i + size[v]];
        const vector<long long>& take = dp[i + 1];
        int w = cost[v];
        vector<long long> row(skip);
        for (int c = max(w, 0); c <= capacity; c++)
            row[c] = max(row[c], take[c - w] + value[v]);
        dp[i] = move(row);
    }
    return dp[0][capacity];
}
