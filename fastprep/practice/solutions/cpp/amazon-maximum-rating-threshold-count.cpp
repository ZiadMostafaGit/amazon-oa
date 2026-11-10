// Counting sort with values capped at n: bucket[min(r, n)], then scan k from n down with a suffix count. O(n).
int maximumRatingThreshold(vector<int>& ratings) {
    int n = ratings.size();
    vector<int> bucket(n + 1, 0);
    for (int r : ratings) {
        int idx = min(r, n);
        if (idx < 0) idx += n + 1;  // ratings are non-negative; a negative one wraps like a Python index
        bucket[idx]++;
    }
    int atLeast = 0;
    for (int k = n; k >= 1; k--) {
        atLeast += bucket[k];
        if (atLeast >= k) return k;
    }
    return 0;
}
