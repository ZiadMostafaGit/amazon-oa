# Prefix/suffix runs of ones: window [i, i+k) yields left[i-1] + k + right[i+k]; also keep the best existing run.
def solve(log: str, k: int) -> int:
    n = len(log)
    if n == 0:
        return 0
    k = max(0, min(k, n))
    left = [0] * (n + 1)   # left[i] = ones ending just before i
    for i in range(n):
        left[i + 1] = left[i] + 1 if log[i] == '1' else 0
    right = [0] * (n + 1)  # right[i] = ones starting at i
    for i in range(n - 1, -1, -1):
        right[i] = right[i + 1] + 1 if log[i] == '1' else 0
    best = max(left)
    for i in range(n - k + 1):
        best = max(best, left[i] + k + right[i + k])
    return best
