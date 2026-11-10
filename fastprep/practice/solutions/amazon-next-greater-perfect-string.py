# Keep the longest perfect prefix possible, bump the latest position that can grow, then fill the rest with the smallest "abab..." tail.
def nextGreaterPerfectString(s: str) -> str:
    n = len(s)
    p = n  # s[:p] is the longest perfect prefix
    for i in range(1, n):
        if s[i] == s[i - 1]:
            p = i
            break
    for j in range(min(p, n - 1), -1, -1):
        prev = s[j - 1] if j > 0 else ''
        for c in range(ord(s[j]) + 1, ord('z') + 1):
            ch = chr(c)
            if ch != prev:
                out = list(s[:j]) + [ch]
                while len(out) < n:
                    out.append('a' if out[-1] != 'a' else 'b')
                return ''.join(out)
    return "-1"
