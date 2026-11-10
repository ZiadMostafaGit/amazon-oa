# AP run lengths ending at / starting at each index; changing a[i] either extends one side or bridges both when the gap splits evenly.
from typing import List


def longestArithmeticSubarrayAfterOneChange(deviation: List[int]) -> int:
    a = deviation
    n = len(a)
    if n <= 2:
        return n
    L = [1] * n
    for i in range(1, n):
        L[i] = 2 if i == 1 or a[i] - a[i - 1] != a[i - 1] - a[i - 2] else L[i - 1] + 1
    R = [1] * n
    for i in range(n - 2, -1, -1):
        R[i] = 2 if i == n - 2 or a[i + 1] - a[i] != a[i + 2] - a[i + 1] else R[i + 1] + 1
    best = max(L)
    for i in range(n):
        if i > 0:
            best = max(best, L[i - 1] + 1)
        if i < n - 1:
            best = max(best, R[i + 1] + 1)
        if 0 < i < n - 1 and (a[i + 1] - a[i - 1]) % 2 == 0:
            d = (a[i + 1] - a[i - 1]) // 2
            left = L[i - 1] if i >= 2 and a[i - 1] - a[i - 2] == d else 1
            right = R[i + 1] if i <= n - 3 and a[i + 2] - a[i + 1] == d else 1
            best = max(best, left + 1 + right)
    return min(best, n)
