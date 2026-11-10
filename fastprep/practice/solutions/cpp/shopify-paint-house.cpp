// Keep the cheapest total ending in each color; each house adds its cost to the best of the other two colors. O(n).
int minPaintCost(vector<vector<int>>& costs) {
    int a = 0, b = 0, c = 0;
    for (auto& h : costs) {
        int na = h[0] + min(b, c);
        int nb = h[1] + min(a, c);
        int nc = h[2] + min(a, b);
        a = na; b = nb; c = nc;
    }
    return min({a, b, c});
}
