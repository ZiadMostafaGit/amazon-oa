"""The editor's language servers for Go (gopls) and Python
(pyright): how each one's workspace and document are made. See lsp.py.

Each document is your code as the runner compiles it, so what the server
says is what the judge will say:
  Go      golang.prepare (package main + auto-imports on line 1), then the
          node types the runner provides
  Python  your code as is; ListNode/TreeNode are builtins (__builtins__.pyi),
          as the runner's namespace makes them
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import time

import golang
import lsp


def _env(workdir: str, **more) -> dict:
    env = {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": workdir,
           "XDG_CACHE_HOME": os.path.join(workdir, ".cache"), "LANG": "C.UTF-8"}
    env.update(more)
    return env


# ---------------------------------------------------------------------------
def _gopls():
    """On the PATH, or where `go install` puts it."""
    own = os.path.join(os.path.expanduser("~"), "go", "bin", "gopls")
    return shutil.which("gopls") or (own if os.access(own, os.X_OK) else None)


class GoSpec(lsp.Spec):
    name = "go"
    language_id = "go"
    filename = "solution.go"
    start_timeout = 90
    settle = 1.0                # type errors first, its analyzers (nilness, printf...) ~0.6 s later
    probe = ("package main\n\nimport \"strings\"\n\nvar _ = strings.\n", 4, 16, "Builder")

    def available(self):
        return bool(_gopls() and shutil.which("go"))

    def argv(self, workdir):
        return [_gopls(), "serve"]

    def env(self, workdir):
        cache = os.path.join(workdir, ".cache")
        return _env(workdir, GOPATH=os.path.join(workdir, "gopath"), GOCACHE=os.path.join(cache, "go-build"),
                    GOFLAGS="-mod=mod", GOPROXY="off", GOTOOLCHAIN="local", GOTELEMETRY="off",
                    GO111MODULE="on", CGO_ENABLED="0")

    def setup(self, workdir):
        ver = "1.22"
        try:
            out = subprocess.run(["go", "env", "GOVERSION"], capture_output=True, text=True, timeout=10).stdout
            m = re.match(r"go(\d+\.\d+)", out.strip())
            if m:
                ver = m.group(1)
        except Exception:
            pass
        with open(os.path.join(workdir, "go.mod"), "w") as f:
            f.write("module fp\n\ngo %s\n" % ver)

    def text(self, code):
        if not code.strip():
            return "package main\n", 0
        src, shift, _ = golang.prepare(code, judge=False)
        nodes = golang._nodes(code) or ""
        nodes = re.sub(r"^package main\s*", "", nodes)
        return src + "\n// ---- provided by the runner ----\n" + nodes, shift

    def settings(self, section):
        if section in ("gopls", ""):
            return {"usePlaceholders": True, "completeUnimported": True, "staticcheck": False,
                    "deepCompletion": True, "matcher": "Fuzzy", "semanticTokens": False,
                    "analyses": {"unusedparams": False, "unusedwrite": True, "nilness": True,
                                 "shadow": False, "useany": False},
                    "hints": {}, "linksInHover": False, "hoverKind": "FullDocumentation",
                    "diagnosticsDelay": "50ms"}
        return None

    init_options = {"usePlaceholders": True, "completeUnimported": True, "deepCompletion": True,
                    "matcher": "Fuzzy", "linksInHover": False, "hoverKind": "FullDocumentation",
                    "analyses": {"unusedparams": False, "unusedwrite": True, "nilness": True},
                    "diagnosticsDelay": "50ms"}


# ---------------------------------------------------------------------------
PY_BUILTINS = '''# what the runner puts in your module's namespace
from typing import Optional

class ListNode:
    val: int
    next: Optional[ListNode]
    def __init__(self, val: int = 0, next: Optional[ListNode] = None) -> None: ...

class TreeNode:
    val: int
    left: Optional[TreeNode]
    right: Optional[TreeNode]
    def __init__(self, val: int = 0, left: Optional[TreeNode] = None,
                 right: Optional[TreeNode] = None) -> None: ...
'''

PY_CONFIG = {
    "typeCheckingMode": "standard",
    "pythonVersion": "3.12",
    "reportMissingModuleSource": "none",
    # LeetCode-style code narrows Optionals by convention; these would be noise
    "reportOptionalMemberAccess": "none",
    "reportOptionalSubscript": "none",
    "reportOptionalIterable": "none",
    "reportOptionalOperand": "none",
    "reportAttributeAccessIssue": "warning",
    "reportArgumentType": "warning",
    "reportCallIssue": "error",
    "reportIndexIssue": "warning",
    "reportReturnType": "warning",
    "reportAssignmentType": "warning",
    "reportOperatorIssue": "warning",
    "reportRedeclaration": "warning",
    "reportPossiblyUnbound": "warning",
    "reportSelfClsParameterName": "warning",
    "reportUnusedExpression": "warning",
    "reportUnusedCoroutine": "error",
}


def _pyright() -> str | None:
    for n in ("pyright-langserver",):
        p = shutil.which(n)
        if p:
            return p
    return None


class PythonSpec(lsp.Spec):
    name = "python"
    language_id = "python"
    filename = "solution.py"
    start_timeout = 90
    probe = ("import collections\nd = collections.deque()\nd.\n", 2, 2, "append")

    def available(self):
        return bool(_pyright())

    def argv(self, workdir):
        return [_pyright(), "--stdio"]

    def env(self, workdir):
        return _env(workdir, NODE_OPTIONS="--max-old-space-size=1024")

    def setup(self, workdir):
        with open(os.path.join(workdir, "__builtins__.pyi"), "w") as f:
            f.write(PY_BUILTINS)
        with open(os.path.join(workdir, "pyrightconfig.json"), "w") as f:
            json.dump(dict(PY_CONFIG, include=["solution.py"]), f)

    def settings(self, section):
        if section in ("python.analysis", ""):
            return {"autoImportCompletions": True, "diagnosticMode": "openFilesOnly",
                    "typeCheckingMode": "standard", "autoSearchPaths": False, "useLibraryCodeForTypes": True}
        if section == "python":
            return {"analysis": self.settings("python.analysis")}
        if section == "pyright":
            return {"disableOrganizeImports": False}
        return None


GO = lsp.register(GoSpec())
PYTHON = lsp.register(PythonSpec())
