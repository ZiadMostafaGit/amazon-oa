// Sort, then binary search the allowed spread D: greedily open a group at the smallest uncovered value and extend it to start + D; D works if <= 3 groups suffice. O(n log n + log(range) log n).
int solution(vector<int>& A) {
    vector<long long> a(A.begin(), A.end());
    sort(a.begin(), a.end());
    int n = a.size();
    auto groups = [&](long long D) {
        int i = 0, g = 0;
        while (i < n) {
            if (++g > 3) return g;
            i = upper_bound(a.begin(), a.end(), a[i] + D) - a.begin();
        }
        return g;
    };
    long long lo = 0, hi = a.back() - a[0];
    while (lo < hi) {
        long long mid = (lo + hi) / 2;
        if (groups(mid) <= 3) hi = mid;
        else lo = mid + 1;
    }
    return lo;
}
