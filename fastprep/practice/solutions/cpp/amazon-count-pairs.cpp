// Distinct values in a set; each value a forms a pair when a + k is also in the set. O(n).
int countPairs(vector<int>& numbers, int k) {
    unordered_set<long long> values(numbers.begin(), numbers.end());
    int pairs = 0;
    for (long long a : values) {
        if (values.count(a + k)) pairs++;
    }
    return pairs;
}
