// Sieve of Eratosthenes: cross out multiples of each prime p starting from p*p. O(n log log n).
vector<int> primesLessThan(int n) {
    if (n < 3) return {};
    vector<bool> isPrime(n, true);
    isPrime[0] = isPrime[1] = false;
    for (long long p = 2; p * p < n; p++)
        if (isPrime[p])
            for (long long q = p * p; q < n; q += p) isPrime[q] = false;
    vector<int> out;
    for (int i = 2; i < n; i++)
        if (isPrime[i]) out.push_back(i);
    return out;
}
