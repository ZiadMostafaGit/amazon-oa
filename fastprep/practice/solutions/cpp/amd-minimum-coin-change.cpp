// best[a] = 1 + min over coins c <= a of best[a - c]; best[0] = 0. O(amount * coins).
int minimumCoins(vector<int>& coins, int amount) {
    const int INF = INT_MAX;
    vector<int> best(amount + 1, INF);
    best[0] = 0;
    for (int a = 1; a <= amount; a++)
        for (int c : coins)
            if (c <= a && best[a - c] != INF && best[a - c] + 1 < best[a])
                best[a] = best[a - c] + 1;
    return best[amount] == INF ? -1 : best[amount];
}
