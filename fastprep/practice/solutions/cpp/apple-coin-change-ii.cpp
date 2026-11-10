// Count combinations: coins in the outer loop so each multiset is built in one fixed coin order. O(amount * coins).
int change(int amount, vector<int>& coins) {
    vector<long long> ways(amount + 1, 0);
    ways[0] = 1;
    for (int c : coins)
        for (int a = c; a <= amount; a++)  // upward: a coin may be reused
            ways[a] += ways[a - c];
    return ways[amount];
}
