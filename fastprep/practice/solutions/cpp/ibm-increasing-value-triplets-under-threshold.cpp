// Sort, then for each smallest element run a two-pointer scan over the suffix counting pairs within budget. O(n^2).
long long triplets(long long t, vector<int>& d) {
    vector<long long> a(d.begin(), d.end());
    sort(a.begin(), a.end());
    long long n = a.size(), total = 0;
    for (long long i = 0; i + 2 < n; i++) {
        long long budget = t - a[i];
        if (a[i + 1] + a[i + 2] > budget) break;  // values only grow, so no later i can work either
        long long m = n - 1 - i;
        if (a[n - 2] + a[n - 1] <= budget) {
            total += m * (m - 1) / 2;  // every pair in the suffix fits
            continue;
        }
        long long lo = i + 1, hi = n - 1;
        while (lo < hi) {
            if (a[lo] + a[hi] <= budget) {
                total += hi - lo;
                lo++;
            } else {
                hi--;
            }
        }
    }
    return total;
}
