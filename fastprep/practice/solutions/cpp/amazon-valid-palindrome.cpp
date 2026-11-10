// Two pointers skipping non-alphanumeric characters, comparing case-folded. O(n).
bool isValidPalindrome(string& s) {
    int i = 0, j = (int)s.size() - 1;
    auto alnum = [](char c) { return isalnum((unsigned char)c) != 0; };
    while (i < j) {
        while (i < j && !alnum(s[i])) i++;
        while (i < j && !alnum(s[j])) j--;
        if (i < j) {
            if (tolower((unsigned char)s[i]) != tolower((unsigned char)s[j])) return false;
            i++;
            j--;
        }
    }
    return true;
}
