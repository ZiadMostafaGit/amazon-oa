// bits(i) = bits(i >> 1) + (i & 1): dropping the last bit gives a smaller, already computed number. O(n).
vector<int> countBits(int n) {
    if (n < 0) return {};
    vector<int> res(n + 1, 0);
    for (int i = 1; i <= n; i++) res[i] = res[i >> 1] + (i & 1);
    return res;
}
