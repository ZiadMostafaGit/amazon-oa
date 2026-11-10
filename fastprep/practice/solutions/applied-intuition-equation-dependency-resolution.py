# Tokenize each flat +/- expression, detect any cycle among defined variables (DFS), then undefined refs, then memoized evaluation.
import re
from typing import List

_TOK = re.compile(r"\s*([a-z]+|\d+|[+-])")


def _parse(expr: str):
    toks = _TOK.findall(expr)
    terms = []  # (sign, kind, value)
    i, op = 0, 1
    while i < len(toks):
        neg = False
        if toks[i] in "+-" and i + 1 < len(toks) and toks[i + 1].isdigit():
            neg = toks[i] == "-"
            i += 1
        t = toks[i]
        i += 1
        if t.isdigit():
            terms.append((op, "n", -int(t) if neg else int(t)))
        else:
            terms.append((op, "v", t))
        if i < len(toks):
            op = 1 if toks[i] == "+" else -1
            i += 1
    return terms


def resolveEquations(equations: List[str]) -> List[str]:
    names, defs = [], {}
    for eq in equations:
        lhs, rhs = eq.split("=", 1)
        name = lhs.strip()
        names.append(name)
        defs[name] = _parse(rhs)
    color = {}
    for s in names:
        if s in color:
            continue
        color[s] = 1
        stack = [(s, iter([t[2] for t in defs[s] if t[1] == "v" and t[2] in defs]))]
        while stack:
            u, it = stack[-1]
            v = next(it, None)
            if v is None:
                color[u] = 2
                stack.pop()
            elif color.get(v) == 1:
                return ["Cyclic Dependency"]
            elif v not in color:
                color[v] = 1
                stack.append((v, iter([t[2] for t in defs[v] if t[1] == "v" and t[2] in defs])))
    for n in names:
        for t in defs[n]:
            if t[1] == "v" and t[2] not in defs:
                return ["Unresolvable equations"]
    val = {}

    def ev(s):
        stack = [s]
        while stack:
            u = stack[-1]
            pend = [t[2] for t in defs[u] if t[1] == "v" and t[2] not in val]
            if pend:
                stack.extend(pend)
                continue
            stack.pop()
            if u in val:
                continue
            total = 0
            for sign, kind, x in defs[u]:
                total += sign * (x if kind == "n" else val[x])
            val[u] = total
        return val[s]

    return ["%s=%d" % (n, ev(n)) for n in names]
