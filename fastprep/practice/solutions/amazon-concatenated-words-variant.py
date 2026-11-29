# Word-break DP per word, using only strictly shorter input words: process words
# by length so the dictionary holds exactly the shorter ones. Output in input order.
from typing import List, Optional, Any


def solve(words: List[str]) -> List[str]:
    good = set()
    shorter = set()
    by_len = sorted({w for w in words if w}, key=len)
    i = 0
    while i < len(by_len):
        L = len(by_len[i])
        j = i
        while j < len(by_len) and len(by_len[j]) == L:
            j += 1
        for w in by_len[i:j]:
            if not shorter:
                continue
            ok = [False] * (L + 1)  # ok[p]: w[:p] splits into >= 1 shorter words
            ok[0] = True
            for p in range(1, L + 1):
                for q in range(p):
                    if ok[q] and w[q:p] in shorter:
                        ok[p] = True
                        break
            if ok[L]:
                good.add(w)
        shorter.update(by_len[i:j])
        i = j
    return [w for w in words if w in good]
