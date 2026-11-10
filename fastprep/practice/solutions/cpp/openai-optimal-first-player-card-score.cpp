// Score-difference DP over the remaining interval; then first player's score = (total + difference) / 2. O(n^2).
long long maxScore(vector<int>& cards) {
    int n = cards.size();
    vector<long long> d(cards.begin(), cards.end());
    for (int len = 2; len <= n; len++)
        for (int i = 0; i + len - 1 < n; i++) {
            int j = i + len - 1;
            d[i] = max(cards[i] - d[i + 1], cards[j] - d[i]);
        }
    long long total = accumulate(cards.begin(), cards.end(), 0LL);
    return n ? (total + d[0]) / 2 : 0;
}
