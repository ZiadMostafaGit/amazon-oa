// Bisection over the reals: the root lies in [0, max(1, x)]; halve the bracket a fixed 100 times. O(1).
double squareRoot(double x) {
    if (x == 0) return 0.0;
    double lo = 0.0, hi = max(1.0, x);
    for (int i = 0; i < 100; i++) {
        double mid = (lo + hi) / 2;
        if (mid * mid < x) lo = mid;
        else hi = mid;
    }
    return (lo + hi) / 2;
}
