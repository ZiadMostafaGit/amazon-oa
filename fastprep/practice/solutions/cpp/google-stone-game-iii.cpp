// Suffix game DP: diff[i] = best (mover - opponent) on stones i..; take 1-3 stones and subtract the opponent's best. O(n).
string stoneGameIII(vector<int>& stoneValue) {
    int n = stoneValue.size();
    vector<long long> diff(n + 4, 0);
    for (int i = n - 1; i >= 0; i--) {
        long long best = LLONG_MIN, taken = 0;
        for (int k = 0; k < 3 && i + k < n; k++) {
            taken += stoneValue[i + k];
            best = max(best, taken - diff[i + k + 1]);
        }
        diff[i] = best;
    }
    return diff[0] > 0 ? "Alice" : diff[0] < 0 ? "Bob" : "Tie";
}
