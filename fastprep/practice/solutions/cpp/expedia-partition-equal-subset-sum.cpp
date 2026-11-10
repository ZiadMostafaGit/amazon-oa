// Equal partition means some subset sums to total/2: subset-sum DP over reachable sums. O(n * total).
bool equalPartition(vector<int>& values) {
    long long total = accumulate(values.begin(), values.end(), 0LL);
    if (total % 2) return false;
    int half = total / 2;
    vector<char> reach(half + 1, 0);
    reach[0] = 1;
    for (int v : values)
        for (int s = half; s >= v; s--)
            if (reach[s - v]) reach[s] = 1;
    return reach[half];
}
