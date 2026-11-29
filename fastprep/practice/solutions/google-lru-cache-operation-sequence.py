# OrderedDict as hash map + recency list: move_to_end on access, popitem(last=False) evicts the LRU key.
from collections import OrderedDict
from typing import List


def solve(capacity: int, operations: List[List[int]]) -> List[int]:
    cache: "OrderedDict[int, int]" = OrderedDict()
    out: List[int] = []
    for op in operations:
        if op[0] == 1:
            if capacity <= 0:
                continue
            key, value = op[1], op[2]
            if key in cache:
                cache[key] = value
                cache.move_to_end(key)
            else:
                if len(cache) >= capacity:
                    cache.popitem(last=False)
                cache[key] = value
        else:
            key = op[1]
            if key in cache:
                cache.move_to_end(key)
                out.append(cache[key])
            else:
                out.append(-1)
    return out
