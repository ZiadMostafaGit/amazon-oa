// dp[i] = cost[i-1] + min(dp[i-k..i-1]) with dp[0] = 0; a monotonic deque gives the window minimum. O(n).
long long getMinimumCost(vector<int>& cost, int k) {
    int n = cost.size();
    vector<long long> dp(n + 1, 0);
    deque<int> dq = {0};
    for (int i = 1; i <= n; i++) {
        while (dq.front() < i - k) dq.pop_front();
        dp[i] = dp[dq.front()] + cost[i - 1];
        while (!dq.empty() && dp[dq.back()] >= dp[i]) dq.pop_back();
        dq.push_back(i);
    }
    return dp[n];
}
