// rem[i][j]: can a[i..j] be removed completely? a[i] leaves in some triple (i, p, j) whose insides vanish first, or
// the block splits into two removable blocks. Then a 1-D DP over prefixes keeps the rest. O(n^3).
int minFinalLength(vector<int>& a) {
    int n = a.size();
    vector<vector<bool>> rem(n, vector<bool>(n, false));
    auto ok = [&](int i, int j) { return i > j || rem[i][j]; };  // empty segments are removable

    for (int len = 3; len <= n; len += 3) {
        for (int i = 0; i + len - 1 < n; i++) {
            int j = i + len - 1;
            bool good = false;
            long long s = (long long)a[i] + a[j];
            for (int p = i + 1; p < j && !good; p += 3)  // i+1..p-1 removable needs (p-i-1) % 3 == 0
                if (2LL * a[p] == s && ok(i + 1, p - 1) && ok(p + 1, j - 1)) good = true;
            for (int k = i + 2; k < j - 2 && !good; k += 3)
                if (rem[i][k] && rem[k + 1][j]) good = true;
            rem[i][j] = good;
        }
    }
    vector<int> best(n + 1, 0);  // best[j] = min length left from the prefix of length j
    for (int j = 1; j <= n; j++) {
        int b = best[j - 1] + 1;
        for (int i = j - 3; i >= 0; i -= 3)
            if (rem[i][j - 1]) b = min(b, best[i]);
        best[j] = b;
    }
    return best[n];
}
