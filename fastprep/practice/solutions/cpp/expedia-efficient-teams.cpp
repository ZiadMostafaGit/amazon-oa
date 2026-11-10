// Sort and pair the smallest with the largest: the only way every pair reaches the same sum. O(n log n).
long long getTotalEfficiency(vector<int>& skill) {
    vector<long long> s(skill.begin(), skill.end());
    sort(s.begin(), s.end());
    int n = s.size();
    long long target = s[0] + s[n - 1], total = 0;
    for (int i = 0; i < n / 2; i++) {
        long long a = s[i], b = s[n - 1 - i];
        if (a + b != target) return -1;
        total += a * b;
    }
    return total;
}
