// Two pointers; at the first mismatch, try skipping either side once and check the rest is a palindrome. O(n).
bool validPalindrome(string& s) {
    auto isPal = [&](int i, int j) {
        while (i < j) {
            if (s[i++] != s[j--]) return false;
        }
        return true;
    };
    int i = 0, j = (int)s.size() - 1;
    while (i < j) {
        if (s[i] != s[j]) return isPal(i + 1, j) || isPal(i, j - 1);
        i++;
        j--;
    }
    return true;
}
