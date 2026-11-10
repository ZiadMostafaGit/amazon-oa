// Sweep line with a difference array over days, then count the days hitting the maximum. O(n + range).
int maximumUserTraffic(vector<int>& login, vector<int>& logout) {
    int n = login.size();
    if (n == 0) return 0;
    long long lo = *min_element(login.begin(), login.end());
    long long hi = *max_element(logout.begin(), logout.end());
    long long size = hi - lo + 2;
    vector<int> diff(size, 0);
    for (int i = 0; i < n; i++) {
        diff[login[i] - lo]++;
        diff[logout[i] - lo + 1]--;
    }
    int best = 0, count = 0, cur = 0;
    for (long long d = 0; d < size - 1; d++) {
        cur += diff[d];
        if (cur > best) {
            best = cur;
            count = 1;
        } else if (cur == best) {
            count++;
        }
    }
    return count;
}
