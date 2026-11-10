# Group printers by threshold t; from each group at most t can print, so take the t largest pages of each group.
from typing import List, Optional, Any
from collections import defaultdict


def getMaxPages(pages: List[int], threshold: List[int]) -> int:
    groups = defaultdict(list)
    for p, t in zip(pages, threshold):
        groups[t].append(p)
    total = 0
    for t, ps in groups.items():
        ps.sort(reverse=True)
        total += sum(ps[:t])
    return total
