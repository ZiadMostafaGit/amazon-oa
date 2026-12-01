# Greedy divide-and-conquer. In any range the first letter of the answer must be
# the range's maximum M, and you can collect EVERY copy of M before anything
# smaller (pick them from one end, always keeping the side that still holds the
# rest), so the prefix is M repeated. Doing that leaves exactly one of the gaps
# between consecutive M's, and you are free to choose which, so the answer is
#   M*count  +  (best answer over the gaps between the M's).
# Each gap excludes M, so its own maximum is strictly smaller; the recursion
# therefore deepens at most 26 times (one per distinct letter), giving O(26*n).
from typing import List, Optional, Any


def solve(key: str) -> str:
    s = key
    n = len(s)

    def best(l: int, r: int) -> str:
        if l > r:
            return ""
        m = max(s[l:r + 1])
        pos = [i for i in range(l, r + 1) if s[i] == m]
        # gaps: before the first M, between consecutive M's, after the last M
        bounds = [(l, pos[0] - 1)]
        for a, b in zip(pos, pos[1:]):
            bounds.append((a + 1, b - 1))
        bounds.append((pos[-1] + 1, r))
        tail = ""
        for a, b in bounds:
            cand = best(a, b)
            if cand > tail:
                tail = cand
        return m * len(pos) + tail

    return best(0, n - 1)
