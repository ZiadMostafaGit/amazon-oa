# Tokenizer + recursive-descent parser (OR < AND < parens) evaluating each rule in order; first match wins, default ACCEPT.
from typing import List

_OPS = ("==", "!=", "<=", ">=", "=", "<", ">")
_FLIP = {"<": ">", ">": "<", "<=": ">=", ">=": "<=", "=": "=", "==": "==", "!=": "!="}


def _tokenize(s: str):
    toks = []
    i, n = 0, len(s)
    while i < n:
        c = s[i]
        if c in " \t\r\n":
            i += 1
        elif c == '"':
            i += 1
            buf = []
            while s[i] != '"':
                if s[i] == "\\":
                    buf.append(s[i + 1])
                    i += 2
                else:
                    buf.append(s[i])
                    i += 1
            i += 1
            toks.append(("lit", "".join(buf)))
        elif c in "()":
            toks.append((c, c))
            i += 1
        elif c in "=!<>":
            for op in _OPS:
                if s.startswith(op, i):
                    toks.append(("op", op))
                    i += len(op)
                    break
        elif c.isdigit() or c in "+-":
            j = i + 1
            while j < n and s[j].isdigit():
                j += 1
            toks.append(("lit", int(s[i:j])))
            i = j
        else:
            j = i
            while j < n and (s[j].isalnum() or s[j] == "_"):
                j += 1
            w = s[i:j]
            if w == "true":
                toks.append(("lit", True))
            elif w == "false":
                toks.append(("lit", False))
            elif w in ("AND", "OR"):
                toks.append((w, w))
            else:
                toks.append(("id", w))
            i = j
    return toks


def _cmp(a, op, b) -> bool:
    if op in ("=", "=="):
        return a == b
    if op == "!=":
        return a != b
    if op == "<":
        return a < b
    if op == "<=":
        return a <= b
    if op == ">":
        return a > b
    return a >= b


class _Parser:
    def __init__(self, toks, attrs):
        self.t = toks
        self.p = 0
        self.attrs = attrs

    def peek(self):
        return self.t[self.p][0] if self.p < len(self.t) else None

    def take(self):
        tok = self.t[self.p]
        self.p += 1
        return tok

    def expr_or(self):
        v = self.expr_and()
        while self.peek() == "OR":
            self.take()
            r = self.expr_and()
            v = v or r
        return v

    def expr_and(self):
        v = self.atom()
        while self.peek() == "AND":
            self.take()
            r = self.atom()
            v = v and r
        return v

    def atom(self):
        if self.peek() == "(":
            self.take()
            v = self.expr_or()
            self.take()  # ')'
            return v
        a = self.take()
        op = self.take()[1]
        b = self.take()
        if a[0] == "id":
            return _cmp(self.attrs[a[1]], op, b[1])
        return _cmp(self.attrs[b[1]], _FLIP[op], a[1])


def evaluateOrderedRules(rules: List[str], attributes: List[str]) -> str:
    attrs = {}
    for a in attributes:
        k, _, v = a.partition("=")
        attrs[k.strip()] = _tokenize(v)[0][1]
    for rule in rules:
        toks = _tokenize(rule)
        action = toks[0][1]
        # toks[1] is the lowercase 'if' identifier
        if _Parser(toks[2:], attrs).expr_or():
            return action
    return "ACCEPT"
