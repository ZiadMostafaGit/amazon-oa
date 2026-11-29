# Projection-free multi-head scaled dot-product attention with a max-shifted softmax.
import math
from typing import List, Optional, Any


def _fmt(x):
    return "%.6f" % x


def multiHeadAttention(query: List[List[int]], key: List[List[int]], value: List[List[int]], heads: int) -> List[str]:
    d = len(query[0])
    hd = d // heads
    scale = math.sqrt(hd)
    out = []
    for q in query:
        row = []
        for h in range(heads):
            lo, hi = h * hd, (h + 1) * hd
            scores = [sum(q[j] * k[j] for j in range(lo, hi)) / scale for k in key]
            m = max(scores)
            w = [math.exp(s - m) for s in scores]
            z = sum(w)
            for j in range(lo, hi):
                row.append(sum(wi * v[j] for wi, v in zip(w, value)) / z)
        out.append(",".join(_fmt(x) for x in row))
    return out
