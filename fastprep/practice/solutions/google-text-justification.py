# Greedy line packing, then distribute the gap spaces left-heavy; last line is left-justified.
from typing import List, Optional, Any


def solve(words: List[str], maxWidth: int) -> List[str]:
    out = []
    i, n = 0, len(words)
    while i < n:
        j, width = i, 0
        while j < n and width + len(words[j]) + (j - i) <= maxWidth:
            width += len(words[j])
            j += 1
        line = words[i:j]
        gaps = len(line) - 1
        if j == n or gaps == 0:
            s = " ".join(line)
            out.append(s + " " * (maxWidth - len(s)))
        else:
            spaces = maxWidth - width
            q, r = divmod(spaces, gaps)
            parts = []
            for k, w in enumerate(line[:-1]):
                parts.append(w + " " * (q + (1 if k < r else 0)))
            parts.append(line[-1])
            out.append("".join(parts))
        i = j
    return out
