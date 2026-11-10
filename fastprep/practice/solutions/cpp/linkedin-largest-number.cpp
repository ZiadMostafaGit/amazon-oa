// Sort by the concatenation comparator: a goes first when a+b > b+a. O(n log n * L).
string largestNumber(vector<int>& nums) {
    vector<string> strs;
    for (int x : nums) strs.push_back(to_string(x));
    sort(strs.begin(), strs.end(), [](const string& a, const string& b) { return a + b > b + a; });
    string res;
    for (const string& s : strs) res += s;
    return res[0] == '0' ? "0" : res;
}
