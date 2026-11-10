# An index survives iff it is a prefix minimum or a suffix maximum (otherwise a smaller left and larger right value always remain).
from typing import List


def feasibleIndicesAfterReduction(arr: List[int]) -> str:
    n = len(arr)
    res = ['0'] * n
    lo = float('inf')
    for i, x in enumerate(arr):
        if x < lo:
            lo = x
            res[i] = '1'
    hi = float('-inf')
    for i in range(n - 1, -1, -1):
        if arr[i] > hi:
            hi = arr[i]
            res[i] = '1'
    return ''.join(res)
