// Prefix-sum residues: two prefixes with the same residue mod k bound a subarray divisible by k. O(n + k).
long long countDivisibleSubarrays(vector<int>& arr, int k) {
    vector<long long> counts(k, 0);
    counts[0] = 1;
    long long cur = 0, total = 0;
    for (int x : arr) {
        cur = ((cur + x) % k + k) % k;  // keep the residue non-negative
        total += counts[cur];
        counts[cur]++;
    }
    return total;
}
