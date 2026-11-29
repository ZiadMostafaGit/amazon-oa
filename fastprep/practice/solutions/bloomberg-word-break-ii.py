# Memoised DFS: sentences(i) = every dictionary word starting at i followed by each sentence of the rest.
from typing import List, Optional, Any
from functools import lru_cache


def wordBreak(s: str, wordDict: List[str]) -> List[str]:
    words = set(wordDict)
    lens = sorted({len(w) for w in words})
    n = len(s)

    @lru_cache(maxsize=None)
    def go(i):
        if i == n:
            return [""]
        out = []
        for L in lens:
            if i + L > n:
                break
            w = s[i:i + L]
            if w in words:
                for rest in go(i + L):
                    out.append(w + (" " + rest if rest else ""))
        return out

    return sorted(go(0))
