// A positive power of two has exactly one set bit, so n & (n - 1) == 0. O(1).
bool isPowerOfTwo(int n) {
    return n > 0 && (n & (n - 1)) == 0;
}
