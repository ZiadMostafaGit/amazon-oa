# Per-thread stack simulation: on each entry count the full root-to-top path, then pick max (frequency, depth) per thread.
from typing import List, Optional, Any


def mostFrequentCallStackPerThread(logs: List[str]) -> List[str]:
    stacks = {}
    counts = {}
    for record in logs:
        tid, _, rest = record.partition("|")
        arrow, name = rest[:2], rest[2:].strip()
        stack = stacks.setdefault(tid, [])
        if arrow == "->":
            stack.append(name)
            c = counts.setdefault(tid, {})
            key = tuple(stack)
            c[key] = c.get(key, 0) + 1
        elif stack:
            stack.pop()
    result = []
    for tid in sorted(counts):
        path, freq = max(counts[tid].items(), key=lambda kv: (kv[1], len(kv[0])))
        result.append("%s|%s|%d" % (tid, ">".join(path), freq))
    return result
