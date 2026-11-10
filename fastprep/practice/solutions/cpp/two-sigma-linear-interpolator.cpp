// Collapse duplicate x knots to (min y, max y), sort them, and binary-search the bracketing segment. O(n log n).
float linear_interpolate(int n, vector<float>& x_knots, vector<float>& y_knots, float x_input) {
    map<double, pair<double, double>> agg;   // x -> (smallest y, largest y)
    size_t m = min(x_knots.size(), y_knots.size());
    for (size_t i = 0; i < m; i++) {
        double x = x_knots[i], y = y_knots[i];
        auto it = agg.find(x);
        if (it == agg.end()) agg[x] = {y, y};
        else {
            it->second.first = min(it->second.first, y);
            it->second.second = max(it->second.second, y);
        }
    }

    vector<double> xs;
    for (auto& kv : agg) xs.push_back(kv.first);
    int k = xs.size();
    double xi = x_input;
    if (k == 0) return 0.0f;
    if (k == 1) return xi <= xs[0] ? agg[xs[0]].first : agg[xs[0]].second;

    // Exact hit on a knot: the smallest y at that x wins.
    if (agg.count(xi)) return agg[xi].first;

    // index of the last knot strictly less than x_input
    int i = int(lower_bound(xs.begin(), xs.end(), xi) - xs.begin()) - 1;
    double x0, x1, y0, y1;
    if (i < 0) {                 // extrapolate left: both knots are right of x_input
        x0 = xs[0]; x1 = xs[1];
        y0 = agg[x0].first; y1 = agg[x1].first;
    } else if (i >= k - 1) {     // extrapolate right: both knots are left of x_input
        x0 = xs[k - 2]; x1 = xs[k - 1];
        y0 = agg[x0].second; y1 = agg[x1].second;
    } else {
        x0 = xs[i]; x1 = xs[i + 1];
        y0 = agg[x0].second;     // knot left of x_input
        y1 = agg[x1].first;      // knot right of x_input
    }
    return y0 + (xi - x0) * (y1 - y0) / (x1 - x0);
}
