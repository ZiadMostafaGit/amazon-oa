// Greedy: sort by end ascending (start descending) and track the two largest chosen points. O(n log n).
int interval(vector<int>& first, vector<int>& last) {
    vector<pair<long long, long long>> intervals;   // (start, end)
    for (size_t i = 0; i < min(first.size(), last.size()); i++) intervals.push_back({first[i], last[i]});
    stable_sort(intervals.begin(), intervals.end(), [](auto& x, auto& y) {
        return make_pair(x.second, -x.first) < make_pair(y.second, -y.first);
    });
    int count = 0;
    const long long NEG = LLONG_MIN / 2;
    long long a = NEG, b = NEG;   // a < b are the two largest points chosen so far
    for (auto [s, e] : intervals) {
        if (s > b) {          // no chosen point inside: take the two rightmost integers
            a = e - 1; b = e;
            count += 2;
        } else if (s > a) {   // only b is inside: add the rightmost integer
            a = b; b = e;
            count += 1;
        }
    }
    return count;
}
