// Weighted completion-time scheduling (Smith's rule): order servers by kill-time / request-rate, compared by cross-multiplying. O(n log n).
int minimumRequests(vector<int>& request, vector<int>& health, int k) {
    int n = request.size();
    vector<pair<long long, long long>> jobs;  // (seconds to bring down, requests per second)
    for (int i = 0; i < n; i++) {
        long long h = health[i];
        long long t = h / k + ((h % k != 0) && ((h < 0) == (k < 0)));  // ceil(h / k)
        jobs.push_back({t, request[i]});
    }
    stable_sort(jobs.begin(), jobs.end(), [](const pair<long long, long long>& a, const pair<long long, long long>& b) {
        return a.first * b.second < b.first * a.second;
    });
    long long total = 0, elapsed = 0;
    for (auto [t, w] : jobs) {
        elapsed += t;
        total += w * elapsed;
    }
    return total + 1;
}
