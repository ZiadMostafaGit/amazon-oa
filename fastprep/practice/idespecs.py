"""The editor's language servers for Go (gopls), Java (jdtls) and Python
(pyright): how each one's workspace and document are made. See lsp.py.

Each document is your code as the runner compiles it, so what the server
says is what the judge will say:
  Go      golang.prepare (package main + auto-imports on line 1), then the
          node types the runner provides
  Java    java.IMPORTS on line 1, your code, then ListNode/TreeNode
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
import java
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
JDTLS_HOME = "/usr/share/jdtls"


class JavaSpec(lsp.Spec):
    name = "java"
    language_id = "java"
    filename = "proj/src/Solution.java"
    root = "proj"
    start_timeout = 180
    _P = "import java.util.*; class Solution { void f() { List<Integer> a = new ArrayList<>(); a. } }\n"
    probe = (_P, 0, _P.index("a. }") + 2, "add")

    def available(self):
        return bool(os.path.isdir(JDTLS_HOME) and shutil.which("java"))

    settle = 0.8
    unused_as_warning = True
    imports_at_top = True

    def skip_action(self, title):
        return title.startswith(("Add Javadoc", "Add @SuppressWarnings", "Generate ", "Organize imports",
                                 "Change modifiers to final", "Add final modifier"))

    def warm(self, srv):
        """Completion answers before the project is imported; type errors only
        come after. Wait for a check that no longer calls the file loose."""
        super().warm(srv)
        deadline = time.time() + self.start_timeout
        k = 0
        while time.time() < deadline:
            k += 1
            if not srv.lock.acquire(timeout=30):
                continue
            try:
                srv._sync(self.probe[0] + "\n" * k)
                v, since = srv.version, srv.synced_at
            finally:
                srv.lock.release()
            d = srv.wait_diagnostics(v, since, 10)
            if d is not None and not any("non-project file" in (x.get("message") or "") for x in d):
                return
            time.sleep(0.5)
        raise RuntimeError("java did not import its project")

    def argv(self, workdir):
        jar = None
        plugins = os.path.join(JDTLS_HOME, "plugins")
        for n in sorted(os.listdir(plugins)):
            if n.startswith("org.eclipse.equinox.launcher_") and n.endswith(".jar"):
                jar = os.path.join(plugins, n)
        conf = os.path.join(workdir, ".jdtls-config")
        return [shutil.which("java"),
                "-Declipse.application=org.eclipse.jdt.ls.core.id1",
                "-Dosgi.bundles.defaultStartLevel=4", "-Declipse.product=org.eclipse.jdt.ls.core.product",
                "-Dosgi.checkConfiguration=true", "-Dosgi.sharedConfiguration.area=" +
                os.path.join(JDTLS_HOME, "config_linux"),
                "-Dosgi.sharedConfiguration.area.readOnly=true", "-Dosgi.configuration.cascaded=true",
                "-Dlog.level=ERROR", "-Duser.home=" + workdir, "-Xms64m", "-Xmx1g", "-XX:+UseSerialGC", "-XX:TieredStopAtLevel=1",
                "-Djava.import.generatesMetadataFilesAtProjectRoot=false",
                "--add-modules=ALL-SYSTEM", "--add-opens", "java.base/java.util=ALL-UNNAMED",
                "--add-opens", "java.base/java.lang=ALL-UNNAMED",
                "-jar", jar, "-configuration", conf, "-data", os.path.join(workdir, ".jdtls-data")]

    def env(self, workdir):
        return _env(workdir, JAVA_HOME=os.path.dirname(os.path.dirname(os.path.realpath(shutil.which("java")))))

    def setup(self, workdir):
        # its own copy of the config area (written to; the shared one is read-only)
        shutil.copytree(os.path.join(JDTLS_HOME, "config_linux"), os.path.join(workdir, ".jdtls-config"))
        # a plain Eclipse project: a loose file only gets syntax checks
        # (in its own folder: the project may not contain jdtls's data area)
        proj = os.path.join(workdir, "proj")
        os.makedirs(os.path.join(proj, "src"), exist_ok=True)
        with open(os.path.join(proj, ".project"), "w") as f:
            f.write("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<projectDescription><name>fp</name>"
                    "<comment></comment><projects></projects><buildSpec><buildCommand>"
                    "<name>org.eclipse.jdt.core.javabuilder</name><arguments></arguments></buildCommand>"
                    "</buildSpec><natures><nature>org.eclipse.jdt.core.javanature</nature></natures>"
                    "</projectDescription>\n")
        with open(os.path.join(proj, ".classpath"), "w") as f:
            f.write("<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<classpath>"
                    "<classpathentry kind=\"src\" path=\"src\"/>"
                    "<classpathentry kind=\"con\" path=\"org.eclipse.jdt.launching.JRE_CONTAINER\"/>"
                    "<classpathentry kind=\"output\" path=\"bin\"/></classpath>\n")

    def text(self, code):
        return java.IMPORTS + code + "\n// ---- provided by the runner ----\n" + java.nodes_for(code), \
            len(java.IMPORTS)

    _settings = {"java": {
        "home": None, "autobuild": {"enabled": True}, "maxConcurrentBuilds": 1,
        "import": {"maven": {"enabled": False}, "gradle": {"enabled": False}},
        "completion": {"enabled": True, "guessMethodArguments": "insertParameterNames",
                       "favoriteStaticMembers": ["java.lang.Math.*", "java.util.Collections.*",
                                                 "java.util.stream.Collectors.*"],
                       "importOrder": ["java", "javax"], "maxResults": 0,
                       "postfix": {"enabled": True}, "chain": {"enabled": True}},
        "signatureHelp": {"enabled": True, "description": {"enabled": True}},
        "saveActions": {"organizeImports": False}, "format": {"enabled": False},
        "errors": {"incompleteClasspath": {"severity": "ignore"}},
        "configuration": {"updateBuildConfiguration": "disabled"},
        "references": {"includeDecompiledSources": False},
        "contentProvider": {"preferred": None},
        "sources": {"organizeImports": {"starThreshold": 99, "staticStarThreshold": 99}},
    }}
    init_options = {"settings": _settings, "extendedClientCapabilities": {
        "classFileContentsSupport": False, "advancedOrganizeImportsSupport": False,
        "generateToStringPromptSupport": False, "hashCodeEqualsPromptSupport": False,
        "resolveAdditionalTextEditsSupport": True, "actionableRuntimeNotificationSupport": False}}

    def settings(self, section):
        if section == "java" or section == "":
            return self._settings["java"]
        cur = self._settings
        for part in section.split("."):
            cur = cur.get(part) if isinstance(cur, dict) else None
        return cur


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
JAVA = lsp.register(JavaSpec())
PYTHON = lsp.register(PythonSpec())
