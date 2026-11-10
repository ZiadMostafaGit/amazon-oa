// Monotonic increasing stack: pop larger earlier digits while removals remain, then trim the tail and leading zeros. O(n).
string removeKdigits(string& num, int k) {
    string stack;
    for (char ch : num) {
        while (k > 0 && !stack.empty() && stack.back() > ch) {
            stack.pop_back();
            k--;
        }
        stack.push_back(ch);
    }
    if (k > 0) stack.resize(stack.size() > (size_t)k ? stack.size() - k : 0);
    size_t first = stack.find_first_not_of('0');
    return first == string::npos ? "0" : stack.substr(first);
}
