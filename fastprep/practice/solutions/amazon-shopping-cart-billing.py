# Per product: min over retail price and every discount row for each of its tags
# (type 0 fixed price, 1 percent off floored, 2 amount off floored at 0); sum.
from typing import List, Optional, Any
from collections import defaultdict


def findLowestPrice(products: List[List[str]], discounts: List[List[str]]) -> int:
    _check(products, discounts)
    tags = defaultdict(list)
    for tag, kind, amount in discounts:
        tags[tag].append((int(kind), int(amount)))
    total = 0
    for row in products:
        price = int(row[0])
        best = price
        for tag in set(row[1:]):
            if tag == "EMPTY":
                continue
            for kind, amount in tags.get(tag, ()):
                if kind == 0:
                    cand = amount
                elif kind == 1:
                    cand = price * (100 - amount) // 100
                else:
                    cand = max(0, price - amount)
                if cand < best:
                    best = cand
        total += best
    return total


solve = findLowestPrice


def _check(products, discounts):
    """Reject inputs outside the constraints (used when generating extra test cases)."""
    import re
    num = re.compile(r"0|[1-9][0-9]*")
    if not (1 <= len(products) <= 1000 and 1 <= len(discounts) <= 1000):
        raise ValueError("bad sizes")
    names = set()
    for row in discounts:
        if len(row) != 3 or not re.fullmatch(r"[a-z0-9]{1,10}", row[0]) or row[1] not in ("0", "1", "2"):
            raise ValueError("bad discount row")
        if not num.fullmatch(row[2]) or int(row[2]) > (100 if row[1] == "1" else 10**5):
            raise ValueError("bad amount")
        names.add(row[0])
    for row in products:
        if not (1 <= len(row) <= 10) or not num.fullmatch(row[0]) or not (1 <= int(row[0]) <= 10**5):
            raise ValueError("bad product row")
        if any(t != "EMPTY" and t not in names for t in row[1:]):
            raise ValueError("unknown tag")
