# dp[i][j] = longest substring of y ending at j that is a subsequence of x[:i].
# Match x[i-1] with y[j-1] (extend dp[i-1][j-1]) or skip x[i-1] (dp[i-1][j]). O(|x||y|).
def longestSubsequence(x: str, y: str) -> int:
    m = len(y)
    prev = [0] * (m + 1)
    best = 0
    for cx in x:
        cur = [0] * (m + 1)
        for j in range(1, m + 1):
            if y[j - 1] == cx:
                v = prev[j - 1] + 1
                if prev[j] > v:
                    v = prev[j]
            else:
                v = prev[j]
            cur[j] = v
            if v > best:
                best = v
        prev = cur
    return best
