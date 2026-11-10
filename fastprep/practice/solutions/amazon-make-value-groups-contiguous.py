# Values whose [first, last] spans overlap must end up as one value: answer = distinct values - number of merged span components.
from typing import List


def minOperationsToMakeValuesContiguous(arr: List[int]) -> int:
    last = {}
    for i, x in enumerate(arr):
        last[x] = i
    components = 0
    reach = -1
    for i, x in enumerate(arr):
        if i > reach:
            components += 1
        reach = max(reach, last[x])
    return len(last) - components
