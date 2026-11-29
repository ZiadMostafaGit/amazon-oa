# Approach: for each length-k block (the last may be shorter), count mismatched mirrored character pairs.
def minChangesForPalindromicBlocks(password: str, k: int) -> int:
    if not (1 <= k <= len(password)) or not password.isalpha() or not password.islower():
        raise ValueError("input outside the constraints")
    total = 0
    n = len(password)
    for start in range(0, n, k):
        i, j = start, min(start + k, n) - 1
        while i < j:
            if password[i] != password[j]:
                total += 1
            i += 1
            j -= 1
    return total



