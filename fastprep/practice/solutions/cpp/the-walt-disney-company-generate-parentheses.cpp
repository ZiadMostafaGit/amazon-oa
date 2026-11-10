// Backtracking: add '(' while fewer than n are open, ')' while it closes an open one. O(Catalan(n) * n).
vector<string> generateParenthesis(int n) {
    vector<string> res;
    string buf;

    function<void(int, int)> bt = [&](int open, int close) {
        if ((int)buf.size() == 2 * n) {
            res.push_back(buf);
            return;
        }
        if (open < n) {
            buf.push_back('(');
            bt(open + 1, close);
            buf.pop_back();
        }
        if (close < open) {
            buf.push_back(')');
            bt(open, close + 1);
            buf.pop_back();
        }
    };

    bt(0, 0);
    return res;
}
