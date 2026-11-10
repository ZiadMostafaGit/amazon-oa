// Merge runs via a hash map holding the run length at each run's endpoints; a new house joins its left and right runs. O(n).
vector<int> solution(vector<int>& queries) {
    unordered_map<long long, int> lengths;
    auto get = [&](long long k) { auto it = lengths.find(k); return it == lengths.end() ? 0 : it->second; };
    int best = 0;
    vector<int> out;
    for (int q : queries) {
        long long x = q;
        if (!lengths.count(x)) {
            int left = get(x - 1), right = get(x + 1);
            int total = left + right + 1;
            lengths[x] = total;
            lengths[x - left] = total;                // only the endpoints need to stay accurate
            lengths[x + right] = total;
            best = max(best, total);
        }
        out.push_back(best);
    }
    return out;
}
