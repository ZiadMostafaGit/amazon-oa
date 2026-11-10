// Counting map, then sort by (frequency, value). O(n log n).
vector<int> itemsSort(vector<int>& items) {
    unordered_map<int, int> freq;
    for (int x : items) freq[x]++;
    vector<int> out = items;
    sort(out.begin(), out.end(), [&](int a, int b) {
        return make_pair(freq[a], a) < make_pair(freq[b], b);
    });
    return out;
}
