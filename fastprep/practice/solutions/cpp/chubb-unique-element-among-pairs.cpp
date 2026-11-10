// XOR cancels pairs (x ^ x = 0), so the XOR of everything is the lone value. O(n).
int singleNumber(vector<int>& nums) {
    int acc = 0;
    for (int v : nums) acc ^= v;
    return acc;
}
