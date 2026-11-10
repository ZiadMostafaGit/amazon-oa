// Keep a count per server id and a running total; each day moves a whole bucket in O(1). O(n + q).
vector<int> getTotalRequests(vector<int>& server, vector<int>& replaced, vector<int>& newId) {
    unordered_map<long long, long long> count;
    long long total = 0;
    for (int id : server) {
        count[id]++;
        total += id;
    }
    vector<int> out;
    for (size_t j = 0; j < replaced.size(); j++) {
        long long oldId = replaced[j], nid = newId[j];
        auto it = count.find(oldId);
        if (it != count.end() && oldId != nid) {
            long long c = it->second;
            count.erase(it);
            total += (nid - oldId) * c;
            count[nid] += c;
        }
        out.push_back(total);
    }
    return out;
}
