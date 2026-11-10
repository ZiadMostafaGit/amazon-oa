// Stack of (character, run length): pop a run once it reaches k. O(n).
string removeDuplicates(string& s, int k) {
    vector<pair<char, int>> stack;
    for (char ch : s) {
        if (!stack.empty() && stack.back().first == ch) {
            if (++stack.back().second == k) stack.pop_back();
        } else {
            stack.push_back({ch, 1});
        }
    }
    string out;
    for (auto [ch, cnt] : stack) out.append(cnt, ch);
    return out;
}
