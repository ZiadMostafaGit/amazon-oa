"""Generate random inputs for a problem from its declared types.

The bank gives every input a type (`int[]`, `String[][]`, `TreeNode`, ...) but
no generator and no constraints in machine-readable form, so these inputs are
type-correct and nothing more: some will violate a problem's rules ("all
distinct", "already sorted", "a valid tiling"). That is handled downstream -
an input the reference solution rejects is discarded rather than counted, so a
disagreement is only ever reported on an input the reference itself accepted.

Shapes stay small on purpose: the point is to find a disagreement quickly, not
to benchmark.
"""

from __future__ import annotations

import copy as _copy

import parsing

WORDS = ["a", "ab", "abc", "b", "bc", "x", "yz", "cat", "dog", "red", "blue", "0", "1", "10"]


def _scalar(rng, t: str, size: int):
    if t in parsing.INT_TYPES:
        return rng.randint(-size, size)
    if t in parsing.REAL_TYPES:
        return round(rng.uniform(-size, size), 3)
    if t in parsing.BOOL_TYPES:
        return rng.random() < 0.5
    if t in parsing.CHAR_TYPES:
        return rng.choice("abcxyz01")
    if t in parsing.STR_TYPES:
        return rng.choice(WORDS)
    return rng.randint(0, size)


def value(rng, typ: str, size: int = 6):
    """One random value of the declared type, as a plain Python structure."""
    t = (typ or "").strip()
    if t == "TreeNode":
        n = rng.randint(0, size)
        out = []
        for i in range(n):
            # a null only after the root, so the encoding stays well-formed
            out.append(None if (i and rng.random() < 0.25) else rng.randint(-size, size))
        return out
    if t == "ListNode":
        return [rng.randint(-size, size) for _ in range(rng.randint(0, size))]
    if t == "ListNode[]":
        return [[rng.randint(-size, size) for _ in range(rng.randint(0, 4))]
                for _ in range(rng.randint(0, 3))]
    el = parsing.element_type(t)
    if el is not None:
        n = rng.randint(0, max(1, size if parsing.depth(t) == 1 else 3))
        return [value(rng, el, size) for _ in range(n)]
    return _scalar(rng, t, size)


def args_for(inputs: list, rng, size: int = 6) -> list:
    """One argument list for a problem, from its first example's declared types."""
    return [value(rng, i.get("type"), size) for i in inputs]


# --------------------------------------------------------------------------
# mutation
# --------------------------------------------------------------------------
# Pure type-driven generation is valid but often meaningless: a problem whose
# input is a list of command words ("ENCODE", "DECODE") gets random nouns and
# the reference just returns nothing. Mutating the problem's OWN example keeps
# its vocabulary and structure, so the variants exercise the same code paths.

def _scalars(value, out: list) -> list:
    if isinstance(value, list):
        for v in value:
            _scalars(v, out)
    elif value is not None:
        out.append(value)
    return out


def mutate(value, rng, pool=None, depth_left: int = 4):
    """A variant of one example value, drawing new material from the example."""
    if pool is None:
        pool = _scalars(value, []) or [0, 1]

    if isinstance(value, list):
        out = list(value)
        for _ in range(rng.randint(1, 3)):
            if not out or depth_left <= 0:
                break
            roll = rng.random()
            if roll < 0.3 and len(out) > 1:                 # drop one
                out.pop(rng.randrange(len(out)))
            elif roll < 0.5:                                # duplicate one
                out.insert(rng.randrange(len(out) + 1), _copy.deepcopy(out[rng.randrange(len(out))]))
            elif roll < 0.7:                                # reorder
                rng.shuffle(out)
            else:                                           # mutate one element
                i = rng.randrange(len(out))
                out[i] = mutate(out[i], rng, pool, depth_left - 1)
        return out

    if isinstance(value, bool):
        return not value if rng.random() < 0.5 else value
    if isinstance(value, int):
        return rng.choice([value, value + rng.randint(-3, 3), -value, 0,
                           rng.choice([p for p in pool if isinstance(p, int)] or [value])])
    if isinstance(value, float):
        return round(rng.choice([value, value + rng.uniform(-2, 2), 0.0]), 3)
    if isinstance(value, str):
        # Strings carry meaning, and the meaning differs by shape. A short
        # string among several distinct ones is a TOKEN - a command, a key, an
        # enum - and editing its characters invents something the problem never
        # allows ("empty" -> "epty"), so tokens are only ever swapped for other
        # tokens the example already used. A single long string is DATA, and
        # character edits are exactly what you want.
        words = [p for p in pool if isinstance(p, str)] or [value]
        vocabulary = {w for w in words if len(w) <= 12}
        looks_like_a_token = len(value) <= 12 and len(vocabulary) >= 2
        if looks_like_a_token:
            return rng.choice(sorted(vocabulary))
        roll = rng.random()
        if roll < 0.4 and len(value) > 1:                   # drop a character
            i = rng.randrange(len(value))
            return value[:i] + value[i + 1:]
        if roll < 0.7 and len(value) > 1:                   # repeat one, making a run
            i = rng.randrange(len(value))
            return value[:i] + value[i] + value[i:]
        if roll < 0.85:
            return rng.choice(words)
        return value
    return value


def variant_of(example_args: list, rng) -> list:
    """Mutate every argument of one example, keeping its shape and vocabulary."""
    pool = []
    for a in example_args:
        _scalars(a, pool)
    return [mutate(a, rng, pool or None) for a in example_args]


# --------------------------------------------------------------------------
# the problem's own rules, learned from its examples (and constraints text)
# --------------------------------------------------------------------------
# Mutation alone invents inputs no judge would ever send: a 4 in a 0/1 grid,
# ragged rows, an empty grid when n >= 1, k larger than the array. Every
# example is a valid input, so whatever ALL of them agree on is taken as a
# rule: the value domain per argument, rectangular grids, non-empty lists,
# n == len(arr), sorted / distinct / permutation arrays, the string alphabet.
# A candidate is repaired where that is unambiguous (clamp a value into the
# domain, recompute n) and rejected where it is not.

import re as _re


def _flat(v, depth=0, out=None):
    out = [] if out is None else out
    if isinstance(v, list):
        for x in v:
            _flat(x, depth + 1, out)
    else:
        out.append(v)
    return out


def _lists_at(v, level):
    """Every list found at nesting `level` (0 = the argument itself)."""
    if level == 0:
        return [v] if isinstance(v, list) else []
    out = []
    if isinstance(v, list):
        for x in v:
            out += _lists_at(x, level - 1)
    return out


def _charclass(s):
    cls = set()
    for ch in s:
        cls.add("lower" if ch.islower() else "upper" if ch.isupper() else
                "digit" if ch.isdigit() else "space" if ch == " " else "other:" + ch)
    return cls


def _int_like(x):
    return isinstance(x, int) and not isinstance(x, bool)


def learn(seeds: list, inputs: list, constraints: str = "") -> dict:
    """seeds: parsed example argument lists. Returns the rules all agree on."""
    text = (constraints or "").lower()
    prof = {"args": [], "eq_len": [], "len_of": {}, "nonneg_text": False}
    n_args = len(inputs)
    for k in range(n_args):
        t = (inputs[k].get("type") or "").strip()
        vals = [s[k] for s in seeds if len(s) > k]
        name = (inputs[k].get("name") or "").lower()
        a = {"type": t, "name": name}
        if t in ("ListNode", "ListNode[]", "TreeNode"):
            vals = [_node_plain(v, t) for v in vals]
            lists = [x for v in vals for x in (v if t == "ListNode[]" else [v])]
            nums = [x for l in lists for x in l if _int_like(x)]
            if nums:
                lo = min(nums)
                a["lo"] = lo if lo < 0 else (1 if lo >= 1 else 0)
                a["hi"] = max(max(nums) * 2, max(nums) + 5, 10)
            if t != "TreeNode" and any(len(l) >= (2 if t == "ListNode[]" and len(lists) >= 2 else 3)
                                       for l in lists) and \
                    all(l == sorted(l) for l in lists):
                a["sorted_lists"] = True
            a["depth"] = 1 if t == "ListNode[]" else 0
            a["nonempty"] = [bool(vals) and all(len(v) > 0 for v in vals)]
            prof["args"].append(a)
            continue
        nums = [x for v in vals for x in _flat(v) if _int_like(x)]
        if nums:
            obs = set(nums)
            binary_text = bool(_re.search(r"\b%s\b[^.;\n]*\b(0 or 1|either 0 or 1|binary)" % _re.escape(name), text)) \
                or (("0 or 1" in text or "binary" in text) and obs <= {0, 1})
            if obs <= {0, 1} and (binary_text or parsing.depth(t) >= 1):
                a["domain"] = [0, 1]
            elif obs <= {-1, 0, 1} and -1 in obs and parsing.depth(t) >= 1:
                a["domain"] = [-1, 0, 1]
            else:
                lo = min(nums)
                a["lo"] = lo if lo < 0 else (1 if lo >= 1 else 0)
                a["hi"] = max(max(nums) * 2, max(nums) + 5, 10)
        strs = [x for v in vals for x in _flat(v) if isinstance(x, str)]
        if strs and t in ("String", "String[]", "String[][]", "List<String>", "List<List<String>>",
                          "char", "char[]", "char[][]"):
            cls = set()
            for s in strs:
                cls |= _charclass(s)
            a["alphabet"] = cls
            if all(len(s) == 1 for s in strs) and t.startswith("String"):
                a["single_chars"] = True
            if all(s for s in strs):
                a["nonempty_str"] = True
            tokens = set(strs)
            if len(tokens) <= 12 and all(len(s) <= 12 for s in tokens) and len(strs) >= 2 * len(tokens):
                a["tokens"] = sorted(tokens)
        d = parsing.depth(t) if t not in ("TreeNode", "ListNode") else 0
        if t == "ListNode[]":
            d = 1
        a["depth"] = d
        if d >= 1 and vals:
            a["nonempty"] = [all(len(x) > 0 for v in vals for x in _lists_at(v, lv) if True)
                             and any(_lists_at(v, lv) for v in vals) for lv in range(d)]
            if d >= 2:
                a["rect"] = all(len({len(r) for r in v}) <= 1 for v in vals) and \
                    any(len(v) >= 2 for v in vals)
            ints1 = [v for v in vals if all(_int_like(x) for x in v)] if d == 1 else []
            if d == 1 and ints1 and len(ints1) == len(vals) and t not in ("ListNode[]",):
                big = [v for v in vals if len(v) >= 3]
                if big:
                    if all(v == sorted(v) for v in vals):
                        a["sorted"] = True
                    if all(len(set(v)) == len(v) for v in vals) and any(len(v) >= 4 for v in vals):
                        a["distinct"] = True
                    if all(sorted(v) == list(range(1, len(v) + 1)) for v in vals):
                        a["perm1"] = True
                    elif all(sorted(v) == list(range(len(v))) for v in vals):
                        a["perm0"] = True
        prof["args"].append(a)
    # relations between arguments
    for i in range(n_args):
        ti = prof["args"][i]
        if ti["depth"] != 0 or not all(_int_like(s[i]) for s in seeds if len(s) > i) or not seeds:
            continue
        for j in range(n_args):
            if i == j or prof["args"][j]["depth"] < 1:
                continue
            if all(s[i] == len(s[j]) for s in seeds):
                prof["len_of"][i] = (j, 0)
                break
            if prof["args"][j]["depth"] >= 2 and all(s[j] and s[i] == len(s[j][0]) for s in seeds):
                prof["len_of"][i] = (j, 1)
                break
        if i in prof["len_of"]:
            continue
        for j in range(n_args):
            if i == j or prof["args"][j]["depth"] < 1:
                continue
            if all(0 <= s[i] <= len(s[j]) for s in seeds) and any(len(s[j]) >= 3 for s in seeds):
                ti["at_most_len"] = j
                break
    lists = [j for j in range(n_args) if prof["args"][j]["depth"] >= 1
             and prof["args"][j]["type"] not in ("String",)]
    for x in range(len(lists)):
        for y in range(x + 1, len(lists)):
            i, j = lists[x], lists[y]
            if all(len(s[i]) == len(s[j]) for s in seeds) and any(len(s[i]) >= 2 for s in seeds):
                prof["eq_len"].append((i, j))
    return prof


def _fix_scalar(x, a, rng):
    if _int_like(x):
        if "domain" in a:
            return x if x in a["domain"] else rng.choice(a["domain"])
        if "lo" in a:
            if x < a["lo"]:
                return rng.randint(a["lo"], max(a["lo"], min(a["hi"], a["lo"] + 9)))
            if x > a["hi"]:
                return a["hi"]
        return x
    if isinstance(x, str) and "alphabet" in a:
        if a.get("tokens") and x not in a["tokens"]:
            return rng.choice(a["tokens"])
        if a.get("nonempty_str") and not x:
            return None
        if not _charclass(x) <= a["alphabet"]:
            return None
        if a.get("single_chars") and len(x) != 1:
            return None
    return x


def _fix(v, a, rng, level=0):
    if isinstance(v, list):
        out = []
        for x in v:
            y = _fix(x, a, rng, level + 1)
            if y is None and not isinstance(x, list) and x is not None:
                return None
            out.append(y)
        return out
    if v is None:
        return None
    y = _fix_scalar(v, a, rng)
    return y


def conform(raw: list, prof: dict, rng):
    """A candidate brought in line with the learned rules, or None to reject."""
    if not prof:
        return raw
    out = list(raw)
    for k, a in enumerate(prof["args"]):
        if k >= len(out):
            break
        v = out[k]
        t = a["type"]
        if t in ("TreeNode", "ListNode", "ListNode[]"):
            v = _node_plain(v, t)
            fix = (lambda x: x if x is None else _fix_scalar(x, a, rng)) if "lo" in a else (lambda x: x)
            if t == "ListNode[]":
                v = [[fix(x) for x in l] for l in v]
                if a.get("sorted_lists"):
                    v = [sorted(l) for l in v]
            else:
                v = [fix(x) for x in v]
                if t == "ListNode" and a.get("sorted_lists"):
                    v = sorted(v)
                if t == "TreeNode" and v and v[0] is None:
                    v = []
            if a.get("nonempty") and a["nonempty"][0] and not v:
                return None
            out[k] = v
            continue
        v = _fix(v, a, rng)
        if v is None and raw[k] is not None:
            return None
        d = a.get("depth", 0)
        if d >= 1:
            for lv, need in enumerate(a.get("nonempty") or []):
                if need and any(len(x) == 0 for x in _lists_at(v, lv)):
                    return None
                if need and not _lists_at(v, lv) and lv == 0:
                    return None
            if a.get("rect") and len({len(r) for r in v}) > 1:
                return None
            if a.get("perm1"):
                v = list(range(1, len(v) + 1)); rng.shuffle(v)
            elif a.get("perm0"):
                v = list(range(len(v))); rng.shuffle(v)
            else:
                if a.get("distinct"):
                    seen, dd = set(), []
                    for x in v:
                        if x not in seen:
                            seen.add(x); dd.append(x)
                    v = dd
                if a.get("sorted"):
                    v = sorted(v)
        out[k] = v
    for i, (j, lv) in prof["len_of"].items():
        if j < len(out) and isinstance(out[j], list):
            if lv == 0:
                out[i] = len(out[j])
            else:
                if not out[j] or not isinstance(out[j][0], list):
                    return None
                out[i] = len(out[j][0])
    for k, a in enumerate(prof["args"]):
        j = a.get("at_most_len")
        if j is not None and _int_like(out[k]) and not (0 <= out[k] <= len(out[j])):
            lo = max(0, a.get("lo", 0))
            if len(out[j]) < lo:
                return None
            out[k] = rng.randint(lo, len(out[j]))
    for i, j in prof["eq_len"]:
        if len(out[i]) != len(out[j]):
            return None
    return out


def _rand_scalar(a, rng, size):
    t = parsing.base_type(a["type"]) if a["type"] not in ("TreeNode", "ListNode", "ListNode[]") else "int"
    if "domain" in a:
        return rng.choice(a["domain"])
    if "lo" in a and t in parsing.INT_TYPES | {"Integer", "Long"}:
        hi = min(a["hi"], a["lo"] + max(size * 3, 9))
        return rng.randint(a["lo"], hi)
    if "alphabet" in a:
        if a.get("tokens"):
            return rng.choice(a["tokens"])
        pool = ""
        if "lower" in a["alphabet"]: pool += "abcde"
        if "upper" in a["alphabet"]: pool += "ABC"
        if "digit" in a["alphabet"]: pool += "0123"
        pool += "".join(c.split(":", 1)[1] for c in a["alphabet"] if c.startswith("other:"))
        pool = pool or "ab"
        n = 1 if a.get("single_chars") or t in parsing.CHAR_TYPES else rng.randint(1 if a.get("nonempty_str") else 0, size)
        return "".join(rng.choice(pool) for _ in range(n))
    return _scalar(rng, t, size)


def fresh(prof: dict, inputs: list, rng, size: int = 5) -> list:
    """A new argument list drawn from the learned rules (not from an example)."""
    out = []
    for k, i in enumerate(inputs):
        a = prof["args"][k] if prof and k < len(prof["args"]) else {"type": i.get("type")}
        t = a["type"]
        d = a.get("depth", 0)
        if t in ("TreeNode", "ListNode", "ListNode[]") or not prof:
            out.append(value(rng, t, size))
            continue
        ne = a.get("nonempty") or []
        if d == 0:
            out.append(_rand_scalar(a, rng, size))
        elif d == 1:
            n = rng.randint(1 if (ne and ne[0]) else 0, size)
            out.append([_rand_scalar(a, rng, size) for _ in range(n)])
        else:
            rows = rng.randint(1 if (ne and ne[0]) else 0, size)
            cols = rng.randint(1 if (len(ne) > 1 and ne[1]) else 0, size)
            grid = []
            for _ in range(rows):
                c = cols if a.get("rect") else rng.randint(1 if (len(ne) > 1 and ne[1]) else 0, size)
                if d == 2:
                    grid.append([_rand_scalar(a, rng, size) for _ in range(c)])
                else:
                    grid.append([[_rand_scalar(a, rng, size) for _ in range(rng.randint(1, 3))] for _ in range(c)])
            out.append(grid)
    return out


def perturb(raw: list, prof: dict, rng) -> list:
    """Change a few single values in place, within each argument's rules."""
    out = [_deep(v) for v in raw]
    for _ in range(rng.randint(1, 4)):
        k = rng.randrange(len(out)) if out else 0
        if not out or not prof or k >= len(prof["args"]):
            break
        a = prof["args"][k]
        if a["type"] in ("TreeNode", "ListNode", "ListNode[]"):
            continue
        paths = []
        def walk(v, p):
            if isinstance(v, list):
                for n, x in enumerate(v):
                    walk(x, p + [n])
            else:
                paths.append(p)
        walk(out[k], [])
        if not paths:
            continue
        p = rng.choice(paths)
        if not p:
            out[k] = _rand_scalar(a, rng, 6)
            continue
        ref = out[k]
        for n in p[:-1]:
            ref = ref[n]
        ref[p[-1]] = _rand_scalar(a, rng, 6)
    return out


def _deep(v):
    return [_deep(x) for x in v] if isinstance(v, list) else v


def _node_plain(v, t):
    """A ListNode / TreeNode (or a list of ListNodes) as plain value lists."""
    if t == "ListNode[]":
        return [_node_plain(x, "ListNode") for x in (v or [])]
    if v is None:
        return []
    if isinstance(v, list):
        return list(v)
    if t == "ListNode":
        return parsing.encode_linked_list(v)
    if t == "TreeNode":
        return parsing.encode_tree(v)
    return v
