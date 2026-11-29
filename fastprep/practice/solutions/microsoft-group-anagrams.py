# Group by a 26-entry letter-count key, then order each group and the groups canonically.
from typing import List, Optional, Any


def groupAnagrams(strs: List[str]) -> List[List[str]]:
    buckets = {}
    for w in strs:
        cnt = [0] * 26
        for ch in w:
            cnt[ord(ch) - 97] += 1
        buckets.setdefault(tuple(cnt), []).append(w)
    groups = [sorted(g) for g in buckets.values()]
    groups.sort()
    return groups
