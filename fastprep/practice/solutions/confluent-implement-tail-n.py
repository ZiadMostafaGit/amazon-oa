# Backward scan from the end with rfind, collecting at most n lines (no full split).
from typing import List, Optional, Any


def tailLastNLines(n: int, fileContents: str) -> List[str]:
    if n <= 0 or not fileContents:
        return []
    end = len(fileContents)
    if fileContents.endswith("\n"):
        end -= 1  # a final LF terminates the last line; it does not start a new one
    lines = []
    stop = end
    while len(lines) < n:
        idx = fileContents.rfind("\n", 0, stop)
        lines.append(fileContents[idx + 1:stop])
        if idx == -1:
            break
        stop = idx
    lines.reverse()
    return lines
