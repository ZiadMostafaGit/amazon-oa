# Sweep the split point keeping left/right letter counts; a letter is shared when both sides have it.
def splitPrefixSuffix(categories: str, k: int) -> int:
    right = [0] * 26
    for ch in categories:
        right[ord(ch) - 97] += 1
    left = [0] * 26
    shared = 0
    ways = 0
    for ch in categories[:-1]:
        c = ord(ch) - 97
        if left[c] == 0 and right[c] > 1:
            shared += 1  # c now appears on both sides
        elif left[c] > 0 and right[c] == 1:
            shared -= 1  # its last copy leaves the right side
        left[c] += 1
        right[c] -= 1
        if shared > k:
            ways += 1
    return ways
