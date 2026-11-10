// Counting sort of half the multiset: smallest half ascending + odd-count middle + its mirror. O(n).
string findEncryptedPassword(string& password) {
    map<char, int> cnt;
    for (char ch : password) cnt[ch]++;
    string first, middle;
    for (auto& [ch, c] : cnt) {
        first += string(c / 2, ch);
        if (c % 2 == 1) middle = string(1, ch);
    }
    string mirror(first.rbegin(), first.rend());
    return first + middle + mirror;
}
