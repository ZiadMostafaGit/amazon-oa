// One scan drops unmatched ')', then the '(' still left on the stack are dropped too. O(n).
string makeParenthesesBalanced(string& s) {
    vector<bool> keep(s.size(), true);
    vector<int> stack;
    for (int i = 0; i < (int)s.size(); i++) {
        if (s[i] == '(') stack.push_back(i);
        else if (s[i] == ')') {
            if (!stack.empty()) stack.pop_back();
            else keep[i] = false;
        }
    }
    for (int i : stack) keep[i] = false;
    string out;
    for (size_t i = 0; i < s.size(); i++)
        if (keep[i]) out += s[i];
    return out;
}
