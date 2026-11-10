// Sort levels, then greedily open a new class whenever a level exceeds the class anchor by more than maxSpread. O(n log n).
int solve(vector<int>& levels, int maxSpread) {
    if (levels.empty()) return 0;
    vector<int> order = levels;
    sort(order.begin(), order.end());
    int classes = 1;
    long long anchor = order[0];
    for (int lv : order) {
        if (lv - anchor > maxSpread) {
            classes++;
            anchor = lv;
        }
    }
    return classes;
}
