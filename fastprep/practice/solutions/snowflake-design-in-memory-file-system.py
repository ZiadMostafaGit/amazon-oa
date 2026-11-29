# Trie of directory dicts with files stored as content-chunk lists; replay operations in order.
# rm deletes the entry from its parent dict, which drops the whole subtree.
from typing import List, Optional, Any


def executeFileSystem(operations: List[List[str]]) -> List[List[str]]:
    _check(operations)
    root = {}  # name -> dict (directory) or list[str] (file content chunks)

    def split(path: str) -> List[str]:
        return [p for p in path.split("/") if p]

    def walk(parts: List[str], create: bool):
        node = root
        for p in parts:
            if p not in node:
                if not create:
                    return None
                node[p] = {}
            node = node[p]
        return node

    out = []
    for op in operations:
        kind = op[0]
        if kind == "mkdir":
            walk(split(op[1]), True)
        elif kind == "addContentToFile":
            parts = split(op[1])
            parent = walk(parts[:-1], True)
            name = parts[-1]
            if name in parent and isinstance(parent[name], list):
                parent[name].append(op[2])
            else:
                parent[name] = [op[2]]
        elif kind == "readContentFromFile":
            parts = split(op[1])
            parent = walk(parts[:-1], False)
            out.append(["".join(parent[parts[-1]])])
        elif kind == "rm":
            parts = split(op[1])
            parent = walk(parts[:-1], False)
            del parent[parts[-1]]
        elif kind == "ls":
            parts = split(op[1])
            if not parts:
                out.append(sorted(root.keys()))
                continue
            parent = walk(parts[:-1], False)
            name = parts[-1]
            entry = parent[name]
            if isinstance(entry, list):
                out.append([name])
            else:
                out.append(sorted(entry.keys()))
    return out


def _check(operations):
    """Reject inputs that break the validity rules (used when generating extra test cases)."""
    import re
    path_re = re.compile(r"/|(/[a-z]{1,30})+")
    arity = {"ls": 2, "mkdir": 2, "addContentToFile": 3, "readContentFromFile": 2, "rm": 2}
    if not (1 <= len(operations) <= 2000):
        raise ValueError("bad size")
    dirs, files = {()}, set()          # live paths, as tuples of components
    ever_dir, ever_file = {()}, set()

    def bad(why):
        raise ValueError(why)

    for op in operations:
        if not op or op[0] not in arity or len(op) != arity[op[0]] or not path_re.fullmatch(op[1]):
            bad("bad operation")
        kind, path = op[0], tuple(p for p in op[1].split("/") if p)
        if kind == "ls":
            if path not in dirs and path not in files:
                bad("missing path")
        elif kind == "mkdir":
            prefixes = [path[:i] for i in range(1, len(path) + 1)]
            if any(p in ever_file for p in prefixes):
                bad("file used as directory")
            dirs.update(prefixes)
            ever_dir.update(prefixes)
        elif kind == "addContentToFile":
            if not path or path[:-1] not in dirs or path in ever_dir:
                bad("bad file path")
            if not re.fullmatch(r"[a-z ]{0,1000}", op[2]):
                bad("bad content")
            files.add(path)
            ever_file.add(path)
        elif kind == "readContentFromFile":
            if path not in files:
                bad("missing file")
        else:
            if not path or (path not in dirs and path not in files):
                bad("bad rm")
            k = len(path)
            dirs = {d for d in dirs if d[:k] != path}
            files = {f for f in files if f[:k] != path}
