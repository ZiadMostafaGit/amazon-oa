// Greedy: sort descending and pair adjacent servers, the smaller of each pair being the primary. O(n log n).
long long solve(vector<int>& memory) {
    vector<int> vals = memory;
    sort(vals.rbegin(), vals.rend());
    long long total = 0;
    for (size_t i = 1; i < vals.size(); i += 2) total += vals[i];
    return total;
}
