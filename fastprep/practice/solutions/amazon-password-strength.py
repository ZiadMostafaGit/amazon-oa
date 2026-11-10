# Greedy: close a piece the moment it holds both a vowel and a consonant; leftovers join the last piece.
def findPasswordStrength(credential: str) -> int:
    count = 0
    v = c = False
    for ch in credential:
        if ch in 'aeiou':
            v = True
        else:
            c = True
        if v and c:
            count += 1
            v = c = False
    return count
