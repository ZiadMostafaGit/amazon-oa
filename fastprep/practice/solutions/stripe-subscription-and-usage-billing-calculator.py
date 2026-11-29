# Event simulation over a 30-day cycle with exact integer arithmetic (costs scaled by 30) plus marginal tier pricing.
from typing import List, Optional, Any


def calculateMonthlyCharges(subscriptions: List[str], changes: List[str], pricing: List[str], usage: List[str]) -> List[List[str]]:
    _check(subscriptions, changes, pricing, usage)
    users = set()
    # sub_id -> [user, cost, start_day, ended]
    subs = {}
    for row in subscriptions:
        uid, sid, cost = row.split(",")
        users.add(uid)
        subs[sid] = [uid, int(cost), 1, False]

    parsed_changes = []
    for row in changes:
        uid, old_id, new_id, new_cost, day = row.split(",")
        uid = uid.strip()
        old_id = old_id.strip()
        new_id = new_id.strip()
        users.add(uid)
        parsed_changes.append((int(day), uid, old_id, new_id, int(new_cost)))
    parsed_changes.sort(key=lambda c: c[0])

    scaled = {}  # user -> sum(cost * days_active)
    for day, uid, old_id, new_id, new_cost in parsed_changes:
        if old_id != "-" and old_id in subs:
            rec = subs[old_id]
            if not rec[3]:
                rec[3] = True
                days = day - rec[2]
                if days > 0:
                    scaled[rec[0]] = scaled.get(rec[0], 0) + rec[1] * days
        subs[new_id] = [uid, new_cost, day, False]

    for rec in subs.values():
        if not rec[3]:
            days = 31 - rec[2]
            if days > 0:
                scaled[rec[0]] = scaled.get(rec[0], 0) + rec[1] * days

    # tiers: product -> sorted list of (upper_bound, unit_price), unlimited last
    tiers = {}
    # "product,upper,price" with upper an integer or INF; "product,price" means INF.
    for row in pricing:
        parts = row.split(",")
        if len(parts) == 2:
            pid, bound, price = parts[0], "INF", parts[1]
        else:
            pid, bound, price = parts
        b = -1 if bound.strip().upper() == "INF" else int(bound)
        tiers.setdefault(pid, []).append((b, int(price)))
    for pid in tiers:
        finite = sorted((b, p) for b, p in tiers[pid] if b >= 0)
        unlimited = [(b, p) for b, p in tiers[pid] if b < 0]
        tiers[pid] = finite + unlimited

    totals_usage = {}
    agg = {}
    for row in usage:
        uid, pid, qty = row.split(",")
        users.add(uid)
        agg[(uid, pid)] = agg.get((uid, pid), 0) + int(qty)

    for (uid, pid), qty in agg.items():
        cost = 0
        prev = 0
        remaining = qty
        for bound, price in tiers.get(pid, []):
            if remaining <= 0:
                break
            if bound < 0:
                cost += remaining * price
                remaining = 0
            else:
                take = min(remaining, bound - prev)
                if take > 0:
                    cost += take * price
                    remaining -= take
                prev = bound
        totals_usage[uid] = totals_usage.get(uid, 0) + cost

    result = []
    for uid in sorted(users):
        total = scaled.get(uid, 0) + totals_usage.get(uid, 0) * 30
        result.append([uid, str(total // 30)])
    return result


def _check(subscriptions, changes, pricing, usage):
    """Reject inputs outside the constraints (used when generating extra test cases)."""
    import re
    ident = re.compile(r"[A-Za-z0-9_]+").fullmatch
    num = re.compile(r"[0-9]+").fullmatch

    def bad(why):
        raise ValueError(why)

    if len(subscriptions) + len(changes) + len(pricing) + len(usage) > 10**4:
        bad("too many records")
    ids = set()
    active = {}                                   # sub id -> (user, start day, from a change)
    for row in subscriptions:
        f = row.split(",")
        if len(f) != 3 or not ident(f[0]) or not ident(f[1]) or not num(f[2]) or int(f[2]) > 10**9:
            bad("bad subscription")
        if f[1] in ids:
            bad("duplicate subscription id")
        ids.add(f[1])
        active[f[1]] = (f[0], 1, False)
    parsed = []
    for row in changes:
        f = row.split(",")
        if (len(f) != 5 or not ident(f[0]) or not (f[1] == "-" or ident(f[1])) or not ident(f[2])
                or not num(f[3]) or int(f[3]) > 10**9 or not num(f[4]) or not 1 <= int(f[4]) <= 30):
            bad("bad change")
        if f[2] in ids:
            bad("new id is not fresh")
        ids.add(f[2])
        parsed.append((int(f[4]), f))
    parsed.sort(key=lambda t: t[0])
    for day, f in parsed:
        if f[1] != "-":
            rec = active.pop(f[1], None)
            if rec is None or rec[0] != f[0] or (rec[2] and day <= rec[1]):
                bad("replacement of an inactive, foreign or same-day subscription")
        active[f[2]] = (f[0], day, True)
    tiers = {}
    for row in pricing:
        f = row.split(",")
        if len(f) == 2:
            f = [f[0], "INF", f[1]]
        if (len(f) != 3 or not ident(f[0]) or not num(f[2]) or int(f[2]) > 10**6
                or not (f[1] == "INF" or (num(f[1]) and 1 <= int(f[1]) <= 10**10))):
            bad("bad pricing row")
        bounds = tiers.setdefault(f[0], [])
        if f[1] in bounds or (f[1] != "INF" and int(f[1]) in [int(b) for b in bounds if b != "INF"]):
            bad("repeated tier bound")
        bounds.append(f[1])
    if any(b.count("INF") != 1 for b in tiers.values()):
        bad("each product needs exactly one unlimited tier")
    for row in usage:
        f = row.split(",")
        if len(f) != 3 or not ident(f[0]) or f[1] not in tiers or not num(f[2]) or int(f[2]) > 10**6:
            bad("bad usage row")
