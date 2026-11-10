// Insertions = |final| - LCS(final, initial). final has unique values, so map each initial value to its index in
// final and the LCS becomes a longest increasing subsequence. O(n log n).
int minimumInsertions(vector<int>& finalList, vector<int>& initialList) {
    unordered_map<int, int> pos;
    for (int i = 0; i < (int)finalList.size(); i++) pos[finalList[i]] = i;
    vector<int> tails;
    for (int v : initialList) {
        auto it = pos.find(v);
        if (it == pos.end()) continue;
        int p = it->second;
        auto k = lower_bound(tails.begin(), tails.end(), p);
        if (k == tails.end()) tails.push_back(p);
        else *k = p;
    }
    return finalList.size() - tails.size();
}
