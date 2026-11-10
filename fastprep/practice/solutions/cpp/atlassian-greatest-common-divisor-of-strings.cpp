// If the two concatenations agree, the answer is the prefix of length gcd(len1, len2); otherwise none exists. O(n + m).
string gcdOfStrings(string& str1, string& str2) {
    if (str1 + str2 != str2 + str1) return "";
    return str1.substr(0, __gcd(str1.size(), str2.size()));
}
