// Simulate the actions, binary-searching the first breakpoint after the current line. O(a log b).
int debuggerFinalLine(int codeLength, vector<int>& breakpoints, vector<string>& actions) {
    int line = 1;
    for (const string& act : actions) {
        if (act == "next") {
            line++;
        } else {
            auto it = upper_bound(breakpoints.begin(), breakpoints.end(), line);
            if (it != breakpoints.end()) line = *it;
        }
    }
    return line;
}
