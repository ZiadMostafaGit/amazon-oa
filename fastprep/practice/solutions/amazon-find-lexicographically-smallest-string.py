# Keep the longest possible prefix of s: scan positions right to left, bump the
# character at the rightmost position i whose prefix s[:i] is already valid to
# the smallest larger letter differing from t[i-1], then fill the suffix with the
# smallest letters avoiding the previous one ("abab..."). "" if no answer exists.


def solve(s: str) -> str:
    n = len(s)
    p = 1  # s[:p] has no equal adjacent characters
    while p < n and s[p] != s[p - 1]:
        p += 1
    for i in range(min(p, n - 1), -1, -1):
        prev = s[i - 1] if i else ""
        for c in range(ord(s[i]) + 1, ord("z") + 1):
            ch = chr(c)
            if ch == prev:
                continue
            t = list(s[:i]) + [ch]
            while len(t) < n:
                t.append("a" if t[-1] != "a" else "b")
            return "".join(t)
    return ""
