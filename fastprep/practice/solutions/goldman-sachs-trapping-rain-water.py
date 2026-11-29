# Two pointers with running left/right maxima. O(n) time, O(1) space.
from typing import List, Optional, Any


def trapRainWater(heights: List[int]) -> int:
    lo, hi = 0, len(heights) - 1
    lmax = rmax = 0
    total = 0
    while lo < hi:
        if heights[lo] <= heights[hi]:
            lmax = max(lmax, heights[lo])
            total += lmax - heights[lo]
            lo += 1
        else:
            rmax = max(rmax, heights[hi])
            total += rmax - heights[hi]
            hi -= 1
    return total
