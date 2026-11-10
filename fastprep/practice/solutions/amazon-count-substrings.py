# Expand around each of the 2n-1 centers, counting every palindrome found.
def countSubstrings(s: str) -> int:
    n = len(s)
    total = 0
    for c in range(2 * n - 1):
        l, r = c // 2, (c + 1) // 2
        while l >= 0 and r < n and s[l] == s[r]:
            total += 1
            l -= 1
            r += 1
    return total
