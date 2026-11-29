// For each length-k block, count mismatched mirrored character pairs. O(n).
int minChangesForPalindromicBlocks(string& password, int k) {
    if (k <= 0) return 0;
    int n = password.size(), total = 0;
    for (int start = 0; start < n; start += k) {
        int i = start, j = min(start + k, n) - 1;
        while (i < j) {
            if (password[i] != password[j]) total++;
            i++;
            j--;
        }
    }
    return total;
}
