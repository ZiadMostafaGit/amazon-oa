# Ordered per-row rule checks (fields, descriptor length, blocklist, name-token overlap); first failure wins.
import re
from typing import List

BLOCKED = {"online store", "ecommerce", "retail", "shop", "general merchandise"}
IGNORED = {"THE", "INC", "INCORPORATED", "LLC", "LTD", "LIMITED", "CORP", "CORPORATION", "COMPANY", "CO"}


def _tokens(s: str) -> set:
    return {t for t in re.split(r"[^A-Za-z0-9]+", s.upper()) if t and t not in IGNORED}


def validateBusinesses(csvData: str) -> List[str]:
    results: List[str] = []
    if not csvData:
        return results
    lines = csvData.split("\n")[1:]
    while lines and lines[-1].strip() == "":
        lines.pop()
    for raw in lines:
        fields = [f.strip() for f in raw.split(",")]
        name = fields[0] if fields else ""
        if len(fields) != 6 or not all(fields):
            code = "MISSING_FIELD"
        elif not (5 <= len(fields[2]) <= 31):
            code = "INVALID_DESCRIPTOR_LENGTH"
        elif fields[2].lower() in BLOCKED:
            code = "GENERIC_DESCRIPTOR"
        else:
            a, b = _tokens(fields[0]), _tokens(fields[1])
            if a and b and 2 * len(a & b) >= min(len(a), len(b)):
                code = "OK"
            else:
                code = "NAME_MISMATCH"
        prefix = "VERIFIED: " if code == "OK" else "NOT VERIFIED: "
        results.append("%s%s | %s" % (prefix, name, code))
    return results
