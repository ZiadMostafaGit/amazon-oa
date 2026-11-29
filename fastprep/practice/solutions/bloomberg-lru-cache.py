# OrderedDict as an LRU: move_to_end on hit/update, popitem(last=False) to evict.
from collections import OrderedDict
from typing import List, Optional, Any


def runLruCache(capacity: int, operations: List[str], arguments: List[List[int]]) -> List[int]:
    cache = OrderedDict()
    out = []
    for op, args in zip(operations, arguments):
        if op == 'put':
            key, val = args[0], args[1]
            if key in cache:
                cache.move_to_end(key)
            cache[key] = val
            if len(cache) > capacity:
                cache.popitem(last=False)
        else:
            key = args[0]
            if key in cache:
                cache.move_to_end(key)
                out.append(cache[key])
            else:
                out.append(-1)
    return out
