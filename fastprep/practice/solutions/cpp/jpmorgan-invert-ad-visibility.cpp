// XOR with the all-ones mask spanning the value's significant bits. O(log n).
int invertAdVisibility(int base10) {
    if (base10 <= 0) return 0;
    int bits = 32 - __builtin_clz(base10);
    long long mask = (1LL << bits) - 1;
    return base10 ^ mask;
}
