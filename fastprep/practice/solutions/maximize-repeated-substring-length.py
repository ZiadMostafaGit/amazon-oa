# For each half-length d, scan for a run of d positions where s[i] and s[i+d] can be made equal ('?' matches anything).
def maximizeRepeatedSubstringLength(s: str) -> int:
    n = len(s)
    for d in range(n // 2, 0, -1):
        run = 0
        for i in range(n - d):
            a, b = s[i], s[i + d]
            if a == b or a == '?' or b == '?':
                run += 1
                if run == d:
                    return 2 * d
            else:
                run = 0
    return 0
