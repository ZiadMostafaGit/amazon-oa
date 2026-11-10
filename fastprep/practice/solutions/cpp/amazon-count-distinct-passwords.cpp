// Every reversal reduces to an interval [i,j] with s[i] != s[j] (or none), each giving a unique string:
// answer = 1 + #{i<j : s[i] != s[j]}. O(n).
long long countDistinctPasswords(string& password) {
    long long n = password.size();
    long long totalPairs = n * (n - 1) / 2;
    unordered_map<char, long long> cnt;
    for (char ch : password) cnt[ch]++;
    long long samePairs = 0;
    for (auto& [ch, c] : cnt) samePairs += c * (c - 1) / 2;
    return 1 + totalPairs - samePairs;
}
