# Sort indices by (value, index): larger values go to larger positions, ties keep smaller indices first.
from typing import List, Optional, Any


def getMostOutOfData(data: List[int]) -> List[int]:
    return [i + 1 for i in sorted(range(len(data)), key=lambda i: (data[i], i))]
