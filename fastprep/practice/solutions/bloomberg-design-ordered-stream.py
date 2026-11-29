# Store values by id and keep a pointer to the next id to emit; each insert
# advances the pointer over every filled slot. O(n) total.
from typing import List, Optional, Any


def orderedStreamChunks(n: int, ids: List[int], values: List[str]) -> List[List[str]]:
    slot = [None] * (n + 2)
    ptr = 1
    out = []
    for i, v in zip(ids, values):
        slot[i] = v
        chunk = []
        while ptr <= n and slot[ptr] is not None:
            chunk.append(slot[ptr])
            ptr += 1
        out.append(chunk)
    return out
