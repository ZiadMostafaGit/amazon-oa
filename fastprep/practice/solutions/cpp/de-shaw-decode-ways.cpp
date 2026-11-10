// Linear DP: ways for a prefix = ways(i-1) if this digit stands alone + ways(i-2) if the last two form 10..26. O(n).
int countDecodings(string& digits) {
    int n = digits.size();
    if (n == 0) return 0;
    long long prev2 = 1;                       // ways for prefix of length i-2
    long long prev1 = digits[0] != '0' ? 1 : 0; // ways for prefix of length i-1
    if (n == 1) return prev1;
    for (int i = 1; i < n; i++) {
        long long cur = 0;
        if (digits[i] != '0') cur += prev1;
        int two = (digits[i - 1] - '0') * 10 + (digits[i] - '0');
        if (two >= 10 && two <= 26) cur += prev2;
        if (cur == 0) return 0;
        prev2 = prev1;
        prev1 = cur;
    }
    return prev1;
}
