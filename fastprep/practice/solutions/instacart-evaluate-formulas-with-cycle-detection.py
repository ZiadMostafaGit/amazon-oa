# Iterative DFS over the target's dependency closure (cycle/undefined -> ""), then post-order evaluation checking all definitions agree.
from typing import List, Optional, Any


def evaluateFormulas(formulas: List[str], target: str) -> str:
    defs = {}  # name -> list of rhs token lists
    for line in formulas:
        tok = line.split(" ")
        defs.setdefault(tok[0], []).append(tok[2:])

    def is_lit(t):
        b = t[1:] if t[0] == "-" else t
        return b.isdigit()

    refs = {}

    def get_refs(name):
        r = refs.get(name)
        if r is None:
            seen = []
            s = set()
            for rhs in defs[name]:
                for i in range(0, len(rhs), 2):
                    t = rhs[i]
                    if not is_lit(t) and t not in s:
                        s.add(t)
                        seen.append(t)
            r = refs[name] = seen
        return r

    if target not in defs:
        return ""
    color = {target: 1}
    order = []
    stack = [(target, 0)]
    while stack:
        node, idx = stack[-1]
        rs = get_refs(node)
        if idx < len(rs):
            stack[-1] = (node, idx + 1)
            d = rs[idx]
            c = color.get(d, 0)
            if c == 1:
                return ""
            if c == 0:
                if d not in defs:
                    return ""
                color[d] = 1
                stack.append((d, 0))
        else:
            color[node] = 2
            order.append(node)
            stack.pop()

    value = {}
    for name in order:
        v0 = None
        for rhs in defs[name]:
            t = rhs[0]
            acc = int(t) if is_lit(t) else value[t]
            for i in range(1, len(rhs), 2):
                t = rhs[i + 1]
                x = int(t) if is_lit(t) else value[t]
                acc = acc + x if rhs[i] == "+" else acc - x
            if v0 is None:
                v0 = acc
            elif v0 != acc:
                return ""
        value[name] = v0
    return str(value[target])
