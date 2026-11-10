# Hash-map join on (bank, account) for rows whose endDate falls in the target month; label Match / Not Match.
from typing import List


def _in_month(rows: List[str], month: str):
    out = {}
    for row in rows:
        bank, account, _start, end_date, balance = row.split(",")
        if end_date[:7] != month:
            continue
        out[(bank, account)] = (end_date, balance)
    return out


def reconcileMonthlyBalances(primaryRows: List[str], comparisonRows: List[str], month: str) -> List[str]:
    primary = _in_month(primaryRows, month)
    comparison = _in_month(comparisonRows, month)
    out = []
    for key in sorted(primary):
        end_date, balance = primary[key]
        other = comparison.get(key)
        matched = other is not None and int(other[1]) == int(balance)
        out.append("%s,%s,%s,%s,%s" % (key[0], key[1], end_date, balance, "Match" if matched else "Not Match"))
    return out
