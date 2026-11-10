// Track the furthest last occurrence of any letter seen in the current part; cut when i reaches it. O(n).
vector<int> partitionLabels(string& text) {
    unordered_map<char, int> last;
    for (int i = 0; i < (int)text.size(); i++) last[text[i]] = i;
    vector<int> res;
    int start = 0, end = 0;
    for (int i = 0; i < (int)text.size(); i++) {
        end = max(end, last[text[i]]);
        if (i == end) {
            res.push_back(end - start + 1);
            start = i + 1;
        }
    }
    return res;
}
