// One table, one difference: sweep amounts upward to reuse a coin (mode 0), downward to use it once (mode 1). O(amount * coins).
int minimumCoins(vector<int>& coins, int amount, int mode) {
    const int INF = INT_MAX;
    vector<int> best(amount + 1, INF);
    best[0] = 0;
    auto relax = [&](int a, int c) {
        if (best[a - c] != INF && best[a - c] + 1 < best[a]) best[a] = best[a - c] + 1;
    };
    for (int c : coins) {
        if (c > amount) continue;
        if (mode == 0)
            for (int a = c; a <= amount; a++) relax(a, c);
        else
            for (int a = amount; a >= c; a--) relax(a, c);
    }
    return best[amount] == INF ? -1 : best[amount];
}
