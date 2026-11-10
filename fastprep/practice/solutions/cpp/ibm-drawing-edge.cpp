// Each of the n(n-1)/2 vertex pairs is independently present or absent: 2^(n(n-1)/2) mod 1e9+7 by fast power. O(log n).
int drawingEdge(int n) {
    const long long MOD = 1000000007;
    long long e = (long long)n * (n - 1) / 2;
    long long result = 1, base = 2;
    while (e > 0) {
        if (e & 1) result = result * base % MOD;
        base = base * base % MOD;
        e >>= 1;
    }
    return result;
}
