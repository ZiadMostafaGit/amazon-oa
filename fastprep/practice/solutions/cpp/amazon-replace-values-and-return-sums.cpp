// Keep value -> count and the running sum; replacing old by new moves count[old] copies at once. O(n + q).
vector<long long> replaceValuesAndReturnSums(vector<int>& entries, vector<vector<int>>& transactions) {
    unordered_map<long long, long long> count;
    long long total = 0;
    for (int x : entries) {
        count[x]++;
        total += x;
    }
    vector<long long> out;
    for (auto& t : transactions) {
        long long oldV = t[0], newV = t[1];
        auto it = count.find(oldV);
        if (it != count.end() && oldV != newV) {
            long long c = it->second;
            total += (newV - oldV) * c;
            count.erase(it);
            count[newV] += c;
        }
        out.push_back(total);
    }
    return out;
}
