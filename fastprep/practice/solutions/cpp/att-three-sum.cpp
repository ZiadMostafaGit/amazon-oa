// Sort, fix the smallest value, two-pointer the rest; skip repeated values to keep triplets unique. O(n^2).
vector<vector<int>> threeSum(vector<int>& nums) {
    vector<int> a = nums;
    sort(a.begin(), a.end());
    int n = a.size();
    vector<vector<int>> out;
    for (int i = 0; i + 2 < n; i++) {
        if (a[i] > 0) break;
        if (i && a[i] == a[i - 1]) continue;
        int lo = i + 1, hi = n - 1;
        while (lo < hi) {
            long long s = (long long)a[i] + a[lo] + a[hi];
            if (s < 0) lo++;
            else if (s > 0) hi--;
            else {
                out.push_back({a[i], a[lo], a[hi]});
                lo++;
                hi--;
                while (lo < hi && a[lo] == a[lo - 1]) lo++;
            }
        }
    }
    return out;
}
