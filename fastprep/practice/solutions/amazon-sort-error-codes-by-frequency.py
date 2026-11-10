# Count frequencies, then sort by the key (frequency, value).
from collections import Counter
from typing import List


def sortErrorCodesByFrequency(codes: List[int]) -> List[int]:
    freq = Counter(codes)
    return sorted(codes, key=lambda x: (freq[x], x))
