// Memoized interval DP over (start in first, start in second, length): try every split, kept or swapped. O(n^4).
bool isScramble(string& first, string& second) {
    if (first.size() != second.size()) return false;
    int L = first.size();
    unordered_map<long long, bool> memo;

    function<bool(int, int, int)> go = [&](int i, int j, int n) -> bool {
        long long key = ((long long)i * (L + 1) + j) * (L + 1) + n;
        auto it = memo.find(key);
        if (it != memo.end()) return it->second;
        string a = first.substr(i, n), b = second.substr(j, n);
        bool res = false;
        if (a == b) {
            res = true;
        } else {
            string sa = a, sb = b;
            sort(sa.begin(), sa.end());
            sort(sb.begin(), sb.end());
            if (sa == sb) {
                for (int k = 1; k < n && !res; k++) {
                    if (go(i, j, k) && go(i + k, j + k, n - k)) res = true;                 // kept
                    else if (go(i, j + n - k, k) && go(i + k, j, n - k)) res = true;        // swapped
                }
            }
        }
        return memo[key] = res;
    };

    return go(0, 0, L);
}
