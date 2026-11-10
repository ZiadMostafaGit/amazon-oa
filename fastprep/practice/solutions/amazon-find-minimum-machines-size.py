# Total variation is kept exactly by the endpoints plus every turning point (local peak/valley) after merging equal neighbours.
from typing import List, Optional, Any


def findMinimumMachinesSize(machineCapacity: List[int]) -> int:
    a = []
    for v in machineCapacity:
        if not a or a[-1] != v:
            a.append(v)
    if len(a) == 1:
        return 1
    count = 2
    for i in range(1, len(a) - 1):
        if (a[i] - a[i - 1]) * (a[i + 1] - a[i]) < 0:
            count += 1
    return count
