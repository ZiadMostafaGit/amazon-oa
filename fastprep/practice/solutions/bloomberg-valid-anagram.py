# Same multiset of characters <=> same frequency counts (case-sensitive).
from collections import Counter


def checkAnagrams(s: str, t: str) -> int:
    return 1 if len(s) == len(t) and Counter(s) == Counter(t) else 0
