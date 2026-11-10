# Simulation: legacy transform-and-store log list plus independent injectable handlers (callables) fanned out per LOG; searches scan a store with literal OR matching.
from typing import List, Optional, Any, Callable


def _remove_all(log: str, target: str) -> str:
    # Delete non-overlapping literal occurrences left to right.
    if not target:
        return log
    out = []
    i, n, m = 0, len(log), len(target)
    while i < n:
        if log.startswith(target, i):
            i += m
        else:
            out.append(log[i])
            i += 1
    return "".join(out)


def _upper(s: str) -> str:
    return "".join(chr(ord(ch) - 32) if "a" <= ch <= "z" else ch for ch in s)


def _search(store: List[str], dedupe_s: str, kws: List[str]) -> List[str]:
    dedupe = dedupe_s == "true"
    keywords = list(dict.fromkeys(kws))
    row: List[str] = []
    for log in store:
        hits = sum(1 for kw in keywords if kw in log)
        if hits:
            row.extend([log] if dedupe else [log] * hits)
    return row


def _make_handler(spec: List[str], arrays: dict, hid: int) -> Callable[[str], Optional[str]]:
    kind = spec[0]
    if kind == "FILTER":
        target = spec[1]
        return lambda msg: _remove_all(msg, target)
    if kind == "TRUNCATE":
        n = int(spec[1])
        return lambda msg: msg[:n]
    if kind == "UPPERCASE":
        return _upper
    store: List[str] = []
    arrays[hid] = store

    def keep(msg: str) -> Optional[str]:
        store.append(msg)
        return None
    return keep


def processLogs(operations: List[List[str]]) -> List[List[str]]:
    logs: List[str] = []
    handlers: List[Callable[[str], Optional[str]]] = []
    arrays: dict = {}
    result: List[List[str]] = []
    for op in operations:
        kind = op[0]
        if kind == "SEARCH":
            result.append(_search(logs, op[1], op[2:]))
        elif kind in ("REMOVE", "TRUNCATE", "CAPITALIZE"):
            if kind == "REMOVE":
                stored = _remove_all(op[1], op[2])
            elif kind == "TRUNCATE":
                stored = op[1][: int(op[2])]
            else:
                stored = _upper(op[1])
            result.append([str(len(logs))])
            logs.append(stored)
        elif kind == "ADD_HANDLER":
            hid = len(handlers)
            handlers.append(_make_handler(op[1:], arrays, hid))
            result.append([str(hid)])
        elif kind == "LOG":
            row = []
            for h in handlers:
                printed = h(op[1])
                if printed is not None:
                    row.append(printed)
            result.append(row)
        elif kind == "READ_ARRAY":
            result.append(list(arrays[int(op[1])]))
        elif kind == "SEARCH_ARRAY":
            result.append(_search(arrays[int(op[1])], op[2], op[3:]))
    return result
