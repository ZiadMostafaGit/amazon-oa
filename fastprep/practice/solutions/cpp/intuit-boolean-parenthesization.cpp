// Interval DP: T[i][j] / F[i][j] = ways operands i..j evaluate to true / false; try each operator as the last one applied. O(n^3).
long long countTrueWays(string& expression) {
    vector<char> vals, ops;
    for (size_t i = 0; i < expression.size(); i++)
        (i % 2 == 0 ? vals : ops).push_back(expression[i]);
    int n = vals.size();
    vector<vector<long long>> T(n, vector<long long>(n, 0)), F(n, vector<long long>(n, 0));
    for (int i = 0; i < n; i++) {
        T[i][i] = vals[i] == 'T';
        F[i][i] = 1 - T[i][i];
    }
    for (int len = 2; len <= n; len++) {
        for (int i = 0; i + len - 1 < n; i++) {
            int j = i + len - 1;
            long long t = 0, f = 0;
            for (int k = i; k < j; k++) {  // ops[k] splits i..k | k+1..j
                long long lt = T[i][k], lf = F[i][k], rt = T[k + 1][j], rf = F[k + 1][j];
                long long tot = (lt + lf) * (rt + rf), w;
                if (ops[k] == '&') w = lt * rt;
                else if (ops[k] == '|') w = tot - lf * rf;
                else w = lt * rf + lf * rt;  // '^'
                t += w;
                f += tot - w;
            }
            T[i][j] = t;
            F[i][j] = f;
        }
    }
    return T[0][n - 1];
}
