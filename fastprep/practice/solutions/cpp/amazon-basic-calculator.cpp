// Recursive descent: expr = term (+|- term)*, term = atom (*|/ atom)*, atom = number | (expr) | unary sign. O(n).
struct Calculator {
    const string& s;
    size_t pos = 0;
    explicit Calculator(const string& text) : s(text) {}

    void skip() { while (pos < s.size() && s[pos] == ' ') pos++; }

    long long atom() {
        skip();
        if (pos < s.size() && s[pos] == '(') {
            pos++;
            long long v = expr();
            skip();
            if (pos < s.size() && s[pos] == ')') pos++;
            return v;
        }
        if (pos < s.size() && s[pos] == '+') { pos++; return atom(); }
        if (pos < s.size() && s[pos] == '-') { pos++; return -atom(); }
        long long v = 0;
        while (pos < s.size() && isdigit((unsigned char)s[pos])) v = v * 10 + (s[pos++] - '0');
        return v;
    }

    long long term() {
        long long v = atom();
        while (true) {
            skip();
            if (pos < s.size() && (s[pos] == '*' || s[pos] == '/')) {
                char op = s[pos++];
                long long r = atom();
                v = op == '*' ? v * r : v / r;   // C++ division truncates toward zero
            } else {
                return v;
            }
        }
    }

    long long expr() {
        long long v = term();
        while (true) {
            skip();
            if (pos < s.size() && (s[pos] == '+' || s[pos] == '-')) {
                char op = s[pos++];
                long long r = term();
                v = op == '+' ? v + r : v - r;
            } else {
                return v;
            }
        }
    }
};

int solve(string& s) {
    return Calculator(s).expr();
}
