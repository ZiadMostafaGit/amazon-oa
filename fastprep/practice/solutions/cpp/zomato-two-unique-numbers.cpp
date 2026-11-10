// XOR of all = a ^ b; its lowest set bit differs between a and b, so split by that bit and XOR each half. O(n).
vector<int> findTwoUniqueNumbers(vector<int>& nums) {
    long long x = 0;
    for (int v : nums) x ^= v;
    long long low = x & -x;
    long long a = 0;
    for (int v : nums)
        if (v & low) a ^= v;
    long long b = x ^ a;
    return {(int)min(a, b), (int)max(a, b)};
}
