// Bucket prices by remainder mod x and pair remainder r with x - r (r with itself when r == x - r). O(n).
int getDiscountPairs(int x, vector<int>& prices) {
    unordered_map<int, long long> counts;
    for (int p : prices) counts[((p % x) + x) % x]++;
    long long total = 0;
    for (auto [r, c] : counts) {
        int comp = (x - r) % x;
        if (comp == r) {
            total += c * (c - 1) / 2;
        } else if (r < comp) {
            auto it = counts.find(comp);
            if (it != counts.end()) total += c * it->second;
        }
    }
    return total;
}
