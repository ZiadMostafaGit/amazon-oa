# Manacher's algorithm: O(n) palindrome radii on the '#'-interleaved string, keep the leftmost longest.


def longestPalindrome(s: str) -> str:
    n = len(s)
    if n == 0:
        return ""
    t = "^#" + "#".join(s) + "#$"
    m = len(t)
    p = [0] * m
    center = right = 0
    for i in range(1, m - 1):
        if i < right:
            p[i] = min(right - i, p[2 * center - i])
        while t[i + p[i] + 1] == t[i - p[i] - 1]:
            p[i] += 1
        if i + p[i] > right:
            center, right = i, i + p[i]
    best_len, best_start = 0, 0
    for i in range(1, m - 1):
        length = p[i]
        start = (i - length) // 2
        if length > best_len or (length == best_len and start < best_start):
            best_len, best_start = length, start
    return s[best_start:best_start + best_len]
