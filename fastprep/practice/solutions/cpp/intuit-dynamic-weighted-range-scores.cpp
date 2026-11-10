// sum_{p=l..r} (p-l+1)*a[p] = sum p*a[p] - (l-1)*sum a[p]: two Fenwick trees (a[p] and p*a[p]) with point updates. O(log n) per op.
vector<long long> weightedScores(vector<int>& nums, vector<vector<int>>& operations) {
    int n = nums.size();
    vector<long long> t1(n + 1, 0), t2(n + 1, 0), a(n + 1, 0);
    for (int p = 1; p <= n; p++) a[p] = nums[p - 1];

    auto add = [&](int p, long long d) {
        long long dp = d * p;
        for (int i = p; i <= n; i += i & -i) {
            t1[i] += d;
            t2[i] += dp;
        }
    };
    auto pre = [&](int p) {
        long long s1 = 0, s2 = 0;
        for (; p > 0; p -= p & -p) {
            s1 += t1[p];
            s2 += t2[p];
        }
        return make_pair(s1, s2);
    };

    for (int p = 1; p <= n; p++) {  // O(n) build
        t1[p] += a[p];
        t2[p] += a[p] * p;
        int q = p + (p & -p);
        if (q <= n) {
            t1[q] += t1[p];
            t2[q] += t2[p];
        }
    }
    vector<long long> out;
    for (auto& op : operations) {
        if (op[0] == 0) {
            int p = op[1];
            long long v = op[2];
            add(p, v - a[p]);
            a[p] = v;
        } else {
            int l = op[1], r = op[2];
            auto [r1, r2] = pre(r);
            auto [l1, l2] = pre(l - 1);
            out.push_back((r2 - l2) - (long long)(l - 1) * (r1 - l1));
        }
    }
    return out;
}
