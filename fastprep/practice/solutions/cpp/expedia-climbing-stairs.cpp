// ways(i) = ways(i-1) + ways(i-2): Fibonacci with two rolling variables. O(n) time, O(1) space.
int climbStairs(int n) {
    int a = 1, b = 1;  // ways to reach step 0 and step 1
    for (int i = 0; i < n - 1; i++) {
        int next = a + b;
        a = b;
        b = next;
    }
    return b;
}
