// Running left sum against total: index i balances when left == total - left - values[i]. O(n).
int equilibriumIndex(vector<int>& values) {
    long long total = 0, left = 0;
    for (int v : values) total += v;
    for (int i = 0; i < (int)values.size(); i++) {
        if (left == total - left - values[i]) return i;
        left += values[i];
    }
    return -1;
}
