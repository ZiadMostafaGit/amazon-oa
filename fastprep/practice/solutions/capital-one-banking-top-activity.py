# Direct simulation with dicts for balance/activity and a sort for TOP_ACTIVITY ranking.
# Ties break by plain string order: in ASCII '-' < digits < letters, and a prefix sorts first.
from typing import List, Optional, Any


def processBankingOperations(operations: List[List[str]]) -> List[List[str]]:
    _check(operations)
    balance = {}
    activity = {}
    out = []
    for op in operations:
        kind = op[0]
        if kind == "CREATE_ACCOUNT":
            acc = op[1]
            if acc in balance:
                out.append(["false"])
            else:
                balance[acc] = 0
                activity[acc] = 0
                out.append(["true"])
        elif kind == "DEPOSIT":
            acc, amt = op[1], int(op[2])
            if acc not in balance:
                out.append(["-1"])
            else:
                balance[acc] += amt
                activity[acc] += amt
                out.append([str(balance[acc])])
        elif kind == "WITHDRAW":
            acc, amt = op[1], int(op[2])
            if acc not in balance or balance[acc] < amt:
                out.append(["-1"])
            else:
                balance[acc] -= amt
                activity[acc] += amt
                out.append([str(balance[acc])])
        elif kind == "TRANSFER":
            src, dst, amt = op[1], op[2], int(op[3])
            if src not in balance or dst not in balance or src == dst or balance[src] < amt:
                out.append(["-1"])
            else:
                balance[src] -= amt
                balance[dst] += amt
                activity[src] += amt
                activity[dst] += amt
                out.append([str(balance[src])])
        elif kind == "BALANCE":
            acc = op[1]
            out.append([str(balance[acc])] if acc in balance else ["-1"])
        elif kind == "TOP_ACTIVITY":
            n = int(op[1])
            ranked = sorted(activity.items(), key=lambda kv: (-kv[1], kv[0]))
            out.append(["%s(%d)" % (a, v) for a, v in ranked[:n]])
        else:
            out.append([])
    return out


def _check(operations):
    """Reject inputs outside the constraints (used when generating extra test cases)."""
    import re
    acc = re.compile(r"[a-z0-9-]{1,20}")
    num = re.compile(r"[1-9][0-9]*")
    shape = {"CREATE_ACCOUNT": "a", "DEPOSIT": "an", "WITHDRAW": "an", "TRANSFER": "aan",
             "BALANCE": "a", "TOP_ACTIVITY": "k"}
    if not (1 <= len(operations) <= 1000):
        raise ValueError("bad size")
    for op in operations:
        if not op or op[0] not in shape or len(op) != 1 + len(shape[op[0]]):
            raise ValueError("bad operation")
        for kind, field in zip(shape[op[0]], op[1:]):
            ok = (acc.fullmatch(field) if kind == "a" else
                  num.fullmatch(field) and int(field) <= (10**9 if kind == "n" else 1000))
            if not ok:
                raise ValueError("bad field")
