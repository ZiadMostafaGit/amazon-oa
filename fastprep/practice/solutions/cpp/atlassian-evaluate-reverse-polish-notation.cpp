// Stack evaluation of postfix tokens; C++ integer division already truncates toward zero. O(n).
int evalRPN(vector<string>& tokens) {
    vector<long long> stack;
    for (const string& token : tokens) {
        if (token == "+" || token == "-" || token == "*" || token == "/") {
            long long right = stack.back(); stack.pop_back();
            long long left = stack.back(); stack.pop_back();
            if (token == "+") stack.push_back(left + right);
            else if (token == "-") stack.push_back(left - right);
            else if (token == "*") stack.push_back(left * right);
            else stack.push_back(left / right);
        } else {
            stack.push_back(stoll(token));
        }
    }
    return stack.back();
}
