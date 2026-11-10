# Greedy: at the first index with a smaller character later, pull in the LAST occurrence of the suffix minimum.
def smallestStringAfterOneRotation(s: str) -> str:
    n = len(s)
    suf = [''] * (n + 1)
    suf[n] = chr(0x10FFFF)
    for k in range(n - 1, -1, -1):
        suf[k] = min(s[k], suf[k + 1])
    for i in range(n - 1):
        if suf[i + 1] < s[i]:
            c = suf[i + 1]
            j = s.rindex(c)
            return s[:i] + c + s[i:j] + s[j + 1:]
    return s
