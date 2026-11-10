// Sort team indices by (points, goal difference, goals scored) descending, index ascending; take the top two. O(n log n).
vector<int> rankTeams(vector<int>& wins, vector<int>& draws, vector<int>& scored, vector<int>& conceded) {
    int n = wins.size();
    vector<int> order(n);
    iota(order.begin(), order.end(), 0);
    auto key = [&](int i) {
        return make_tuple(-(3LL * wins[i] + draws[i]), -((long long)scored[i] - conceded[i]), -(long long)scored[i], i);
    };
    sort(order.begin(), order.end(), [&](int a, int b) { return key(a) < key(b); });
    return {order[0], order[1]};
}
