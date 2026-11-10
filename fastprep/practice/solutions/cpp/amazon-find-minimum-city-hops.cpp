// BFS where neighbours share a wildcard pattern (one letter replaced by '*'), found via buckets instead of pairwise checks. O(n * L^2).
int findMinimumCityHops(vector<string>& cities, string& startCity, string& endCity) {
    unordered_set<string> unique(cities.begin(), cities.end());
    if (!unique.count(startCity) || !unique.count(endCity)) return -1;
    if (startCity == endCity) return 0;
    unordered_map<string, vector<string>> buckets;
    for (const string& city : unique)
        for (size_t i = 0; i < city.size(); i++) {
            string pattern = city;
            pattern[i] = '*';
            buckets[pattern].push_back(city);
        }
    unordered_set<string> visited{startCity};
    queue<pair<string, int>> q;
    q.push({startCity, 0});
    while (!q.empty()) {
        auto [city, dist] = q.front();
        q.pop();
        for (size_t i = 0; i < city.size(); i++) {
            string pattern = city;
            pattern[i] = '*';
            for (const string& nxt : buckets[pattern]) {
                if (visited.count(nxt)) continue;
                if (nxt == endCity) return dist + 1;
                visited.insert(nxt);
                q.push({nxt, dist + 1});
            }
        }
    }
    return -1;
}
