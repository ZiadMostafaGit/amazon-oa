// Prefix XOR with a hash map of seen prefixes: a subarray has XOR x when prefix ^ earlier == x. O(n).
int subarraysXor(vector<int>& arr, int x) {
    unordered_map<int, int> seen{{0, 1}};
    int prefix = 0, total = 0;
    for (int value : arr) {
        prefix ^= value;
        auto it = seen.find(prefix ^ x);
        if (it != seen.end()) total += it->second;
        seen[prefix]++;
    }
    return total;
}
