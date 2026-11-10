# Rearrangement inequality: sort 1-based indices by (value, index) so big values sit at big multipliers.
from typing import List, Optional, Any


def maximizeSum(data: List[int]) -> List[int]:
    return [i + 1 for i in sorted(range(len(data)), key=lambda i: (data[i], i))]
