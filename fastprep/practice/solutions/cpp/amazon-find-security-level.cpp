// Subarray (l, r] is flagged iff (P[r]-r) == (P[l]-l) mod k and r-l < k: count matches in a sliding window of residues. O(n).
long long findSecurityLevel(vector<int>& pid, int k) {
    int n = pid.size();
    vector<long long> q(n + 1, 0);  // q[i] = (prefix_sum(i) - i) mod k
    long long running = 0;
    for (int i = 1; i <= n; i++) {
        running += pid[i - 1];
        q[i] = ((running - i) % k + k) % k;
    }
    unordered_map<long long, long long> counts;
    long long ans = 0;
    for (int r = 0; r <= n; r++) {
        int drop = r - k;
        if (drop >= 0) counts[q[drop]]--;
        ans += counts[q[r]];
        counts[q[r]]++;
    }
    return ans;
}
