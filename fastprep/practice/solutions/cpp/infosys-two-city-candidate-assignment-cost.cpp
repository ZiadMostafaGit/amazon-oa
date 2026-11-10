// Exchange argument: sort by costA - costB; the half that saves most by going to A goes to A. O(n log n).
long long minimumTwoCityCost(vector<vector<int>>& costs) {
    vector<vector<int>> order = costs;
    sort(order.begin(), order.end(), [](const vector<int>& a, const vector<int>& b) {
        return (long long)a[0] - a[1] < (long long)b[0] - b[1];
    });
    size_t half = order.size() / 2;
    long long total = 0;
    for (size_t i = 0; i < order.size(); i++) total += i < half ? order[i][0] : order[i][1];
    return total;
}
