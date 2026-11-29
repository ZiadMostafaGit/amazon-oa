# Array of values plus value -> index map; remove swaps the victim with the last element.
import random
from typing import List, Optional, Any


def processRandomizedSet(operations: List[str]) -> List[str]:
    vals = []
    pos = {}
    out = []
    for op in operations:
        parts = op.split()
        if parts[0] == "insert":
            x = int(parts[1])
            if x in pos:
                out.append("false")
            else:
                pos[x] = len(vals)
                vals.append(x)
                out.append("true")
        elif parts[0] == "remove":
            x = int(parts[1])
            if x not in pos:
                out.append("false")
            else:
                i = pos.pop(x)
                last = vals.pop()
                if i < len(vals):
                    vals[i] = last
                    pos[last] = i
                out.append("true")
        else:
            out.append(str(vals[random.randrange(len(vals))]))
    return out
