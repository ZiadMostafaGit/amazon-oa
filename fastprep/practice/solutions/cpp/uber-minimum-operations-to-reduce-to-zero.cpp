// Greedy on bits (add or subtract powers of two): a lone 1-bit costs one subtraction; a run of 1-bits is cheaper to
// round up by adding the lowest bit, which carries into one bit. O(log n).
int getMinOperations(long long n) {
    __int128 x = n;  // 128 bits so x + 1 cannot overflow; >> is arithmetic, matching Python for negatives
    int ops = 0;
    while (x != 0) {
        if (x & 1) {
            ops++;
            if ((x & 3) == 3) x++;
            else x--;
        }
        x >>= 1;
    }
    return ops;
}
