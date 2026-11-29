# Count letters; every surplus letter in `first` must be replaced, and each
# replacement fixes exactly one surplus and one deficit.
from collections import Counter


def minimumAnagramReplacements(first: str, second: str) -> int:
    if len(first) != len(second):
        return -1
    a, b = Counter(first), Counter(second)
    return sum(max(0, n - b[ch]) for ch, n in a.items())
