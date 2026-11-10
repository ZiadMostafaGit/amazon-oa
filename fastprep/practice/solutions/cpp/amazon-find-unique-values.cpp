// Sort, pair smallest with largest, and count distinct pair sums (equivalent to distinct averages). O(n log n).
int findUniqueValues(vector<int>& experience) {
    vector<int> arr = experience;
    sort(arr.begin(), arr.end());
    unordered_set<long long> sums;
    int i = 0, j = (int)arr.size() - 1;
    while (i < j) {
        sums.insert((long long)arr[i] + arr[j]);
        i++;
        j--;
    }
    return sums.size();
}
