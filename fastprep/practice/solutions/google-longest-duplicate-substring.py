# Suffix array (prefix doubling) + Kasai LCP: the answer is the largest LCP of adjacent suffixes;
# the first such pair in suffix order gives the lexicographically smallest longest duplicate.


def solve(s: str) -> str:
    n = len(s)
    if n < 2:
        return ""
    rank = [ord(c) for c in s]
    sa = list(range(n))
    k = 1
    while True:
        key = lambda i: (rank[i], rank[i + k] if i + k < n else -1)
        sa.sort(key=key)
        new = [0] * n
        for j in range(1, n):
            new[sa[j]] = new[sa[j - 1]] + (key(sa[j]) != key(sa[j - 1]))
        rank = new
        if rank[sa[-1]] == n - 1:
            break
        k <<= 1
    # Kasai: lcp[r] = LCP(sa[r], sa[r-1])
    best_len, best_pos = 0, 0
    h = 0
    for i in range(n):
        r = rank[i]
        if r == 0:
            h = 0
            continue
        j = sa[r - 1]
        while i + h < n and j + h < n and s[i + h] == s[j + h]:
            h += 1
        if h > best_len or (h == best_len and h > 0 and r < rank[best_pos]):
            best_len, best_pos = h, i
        if h:
            h -= 1
    return s[best_pos:best_pos + best_len]
