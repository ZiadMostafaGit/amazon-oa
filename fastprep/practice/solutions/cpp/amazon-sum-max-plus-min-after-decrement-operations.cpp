// Sort descending and level the top group in whole rounds using arithmetic series, then one partial round. O(n log n).
long long sumMaxPlusMinAfterOperations(vector<int>& arr, int requests) {
    vector<long long> a(arr.begin(), arr.end());
    sort(a.rbegin(), a.rend());
    long long n = a.size();
    long long m = a.back();
    long long left = requests, total = 0;
    long long k = 1;        // the top k elements all equal v
    long long v = a[0];
    while (k < n && a[k] == v) k++;

    while (left > 0) {
        long long rounds = k < n ? v - a[k] : left / k + 1;
        long long r = min(rounds, left / k);
        if (r > 0) {
            long long s = r * v - r * (r - 1) / 2;   // v + (v-1) + ... + (v-r+1)
            total += k * s;
            if (k < n) total += r * k * m;
            else total += s + (k - 1) * (s - r);
            v -= r;
            left -= r * k;
        }
        if (k < n && v == a[k]) {
            while (k < n && a[k] == v) k++;
            continue;
        }
        if (left == 0) break;
        // partial round: fewer than k operations left, each with max v
        long long p = left;
        total += p * v;
        if (k < n) total += p * m;
        else total += v + (p - 1) * (v - 1);
        left = 0;
    }
    return total;
}
