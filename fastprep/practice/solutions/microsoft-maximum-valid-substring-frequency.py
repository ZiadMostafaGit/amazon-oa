# Only length minLength matters: every occurrence of a longer valid substring
# contains an occurrence of its valid length-minLength prefix. Slide a fixed
# window, keep letter counts, and count window strings with few distinct letters.
from collections import Counter


def maxSubstringFrequency(text: str, maxDistinct: int, minLength: int, maxLength: int) -> int:
    n = len(text)
    k = minLength
    if k > n:
        return 0
    letters = Counter(text[:k])
    seen = Counter()
    best = 0
    for i in range(n - k + 1):
        if i:
            out = text[i - 1]
            letters[out] -= 1
            if not letters[out]:
                del letters[out]
            letters[text[i + k - 1]] += 1
        if len(letters) <= maxDistinct:
            s = text[i:i + k]
            seen[s] += 1
            if seen[s] > best:
                best = seen[s]
    return best
