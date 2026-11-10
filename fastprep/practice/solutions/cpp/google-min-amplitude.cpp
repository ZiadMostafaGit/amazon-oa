// Sort; changing up to 3 values = dropping some from the low end and the rest from the high end. Try the 4 splits. O(n log n).
int minAmplitude(vector<int>& A) {
    int n = A.size();
    if (n <= 4) return 0;
    vector<int> a = A;
    sort(a.begin(), a.end());
    long long best = LLONG_MAX;
    for (int i = 0; i < 4; i++) best = min(best, (long long)a[n - 4 + i] - a[i]);
    return best;
}
