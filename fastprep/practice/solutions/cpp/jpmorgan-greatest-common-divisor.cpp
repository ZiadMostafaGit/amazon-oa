// Euclid: gcd(a, b) = gcd(b, a mod b), and gcd(a, 0) = a. O(log min(a, b)).
int greatestCommonDivisor(int a, int b) {
    while (b) {
        int r = a % b;
        a = b;
        b = r;
    }
    return a;
}
