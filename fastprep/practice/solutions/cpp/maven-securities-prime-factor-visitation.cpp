// Smallest-prime-factor sieve, then XOR a flip parity per distinct prime; flip the multiples of each odd-count prime once.
vector<int> lightBulbs(vector<int>& states, vector<int>& numbers) {
    int n = states.size();
    vector<int> res(states);
    if (numbers.empty()) return res;
    int limit = max(1, *max_element(numbers.begin(), numbers.end()));
    vector<int> spf(limit + 1);
    iota(spf.begin(), spf.end(), 0);
    for (long long i = 2; i * i <= limit; i++)
        if (spf[i] == i)
            for (long long j = i * i; j <= limit; j += i)
                if (spf[j] == j) spf[j] = i;
    map<int, int> parity;
    for (int v : numbers) {
        while (v > 1) {
            int p = spf[v];
            parity[p] ^= 1;
            while (v % p == 0) v /= p;
        }
    }
    for (auto [p, odd] : parity)
        if (odd && p <= n)
            for (int pos = p; pos <= n; pos += p) res[pos - 1] ^= 1;
    return res;
}
