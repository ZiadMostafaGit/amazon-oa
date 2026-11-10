# Positional index per word; plain query = ordered subsequence via greedy next-position bisect, AND/OR = set membership.
from bisect import bisect_right
from typing import List


def findDocumentsWithPhrase(documents: List[str], phrase: str) -> List[int]:
    index = {}  # word -> {doc: [positions]}
    for d, doc in enumerate(documents):
        for p, w in enumerate(doc.split()):
            index.setdefault(w, {}).setdefault(d, []).append(p)
    toks = phrase.split()
    if " AND " in phrase or " OR " in phrase:
        words = [t for t in toks if t not in ("AND", "OR")]
        sets = [set(index.get(w, {})) for w in words]
        res = set.intersection(*sets) if "AND" in toks else set.union(*sets)
        return sorted(res)
    first = index.get(toks[0], {})
    out = []
    for d in sorted(first):
        pos = -1
        ok = True
        for w in toks:
            plist = index.get(w, {}).get(d)
            if not plist:
                ok = False
                break
            i = bisect_right(plist, pos)
            if i == len(plist):
                ok = False
                break
            pos = plist[i]
        if ok:
            out.append(d)
    return out
