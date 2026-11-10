// Greedy on sorted lists: each frontend, smallest first, grabs the smallest unused backend it beats. O(n log n).
int getMaxPairs(vector<int>& frontend, vector<int>& backend) {
    vector<int> f = frontend, b = backend;
    sort(f.begin(), f.end());
    sort(b.begin(), b.end());
    int pairs = 0;
    size_t j = 0;
    for (int x : f) {
        if (j < b.size() && x > b[j]) {
            pairs++;
            j++;
        }
    }
    return pairs;
}
