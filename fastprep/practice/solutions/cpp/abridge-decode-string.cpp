// Stack of (text before the group, repeat count): '[' saves the context, ']' expands the group into it. O(output length).
string decodeString(string& s) {
    vector<pair<string, int>> stack;
    string cur;
    int num = 0;
    for (char ch : s) {
        if (isdigit((unsigned char)ch)) {
            num = num * 10 + (ch - '0');
        } else if (ch == '[') {
            stack.push_back({cur, num});
            cur.clear();
            num = 0;
        } else if (ch == ']') {
            auto [prev, k] = stack.back();
            stack.pop_back();
            for (int i = 0; i < k; i++) prev += cur;
            cur = move(prev);
        } else {
            cur += ch;
        }
    }
    return cur;
}
