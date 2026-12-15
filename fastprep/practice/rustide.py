"""rust-analyzer behind the Rust editor: completions that really know the types.

One rust-analyzer process, started in the background when the server starts
and kept warm, serves every completion request. Its workspace is one crate,
main.rs, written into a private temp directory: your code first (so its line
numbers are the editor's), then what the runner provides (TreeNode, ListNode,
`struct Solution;`) and an empty fn main.

rust-analyzer only reads that file and the standard library's sources; with
proc macros, build scripts and cargo check all off it never runs anything,
and it runs as `nobody` when the server is root. A request that takes too
long gets an empty answer, and a process that hangs, dies or grows past
MAX_RSS_MB is replaced - the editor then uses its own completer meanwhile.
"""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import tempfile
import threading
import time

import rust

MAX_RSS_MB = 3072
START_TIMEOUT = 120         # a cold start indexes std; usually 10-20 s
LIMIT = 2000                # what rust-analyzer computes (it leaves filtering to the client)
SEND = 120                  # what goes to the editor, best first

RA = shutil.which("rust-analyzer") if os.environ.get("FP_RUST_IDE", "1") != "0" else None


def _sysroot() -> str | None:
    rustc = shutil.which("rustc")
    if not rustc:
        return None
    try:
        out = subprocess.run([rustc, "--print", "sysroot"], capture_output=True, text=True,
                             timeout=10).stdout.strip()
    except Exception:
        return None
    return out or None


def _src_dir(sysroot: str | None) -> str | None:
    for d in ([os.path.join(sysroot, "lib", "rustlib", "src", "rust", "library")] if sysroot else []) + \
             ["/usr/lib/rustlib/src/rust/library", "/usr/local/lib/rustlib/src/rust/library"]:
        if os.path.isdir(os.path.join(d, "std")):
            return os.path.realpath(d)       # Alpine links it; rust-analyzer wants the real path
    return None


def ide_source(code: str) -> str:
    """Your code, then what the runner adds; every line keeps its number."""
    extra = ["", "// ---- provided by the runner ----"]
    if not rust._defines(code, "TreeNode"):
        extra.append(rust.TREE)
    if not rust._defines(code, "ListNode"):
        extra.append(rust.LIST)
    if not rust._defines(code, "Solution"):
        extra.append("pub struct Solution;")
    if not re.search(r"\bfn\s+main\s*\(", code):
        extra.append("fn main() {}")
    return code + "\n" + "\n".join(extra) + "\n"


TARGET_CFG = ["unix", 'target_os="linux"', 'target_family="unix"', 'target_arch="x86_64"',
              'target_pointer_width="64"', 'target_endian="little"', 'target_env="musl"',
              'target_vendor="unknown"', 'panic="unwind"', 'target_has_atomic="8"',
              'target_has_atomic="16"', 'target_has_atomic="32"', 'target_has_atomic="64"',
              'target_has_atomic="ptr"', "debug_assertions", "overflow_checks"]


DEPS_DIR = os.environ.get("FP_RA_DEPS") or "/usr/local/share/fp-ra"


def project(main: str, src: str | None, sysroot: str | None = None) -> dict:
    """rust-project.json. The standard library goes in `sysroot_project`, as
    plain crates: given only a sysroot, rust-analyzer reads it with `cargo
    metadata`, which needs cargo and network - neither is here, nor should be.
    hashbrown (fetched at image build, see docker/fetch-std-deps.py) is what
    std's HashMap and HashSet are made of; without it their types are unknown."""
    main_crate = {"display_name": "main", "root_module": main, "edition": "2021", "deps": [],
                  "cfg": TARGET_CFG, "is_workspace_member": True}
    if not src:
        return {"crates": [main_crate]}
    crates = []

    def lib(name, root, deps, edition="2024", cfg=()):
        crates.append({"display_name": name, "root_module": root, "edition": edition,
                       "deps": [{"crate": d, "name": n} for n, d in deps],
                       "cfg": TARGET_CFG + list(cfg), "is_workspace_member": False})
        return len(crates) - 1

    core = lib("core", os.path.join(src, "core", "src", "lib.rs"), [])
    alloc = lib("alloc", os.path.join(src, "alloc", "src", "lib.rs"), [("core", core)])
    std_deps = [("core", core), ("alloc", alloc)]
    hb = os.path.join(DEPS_DIR, "hashbrown", "src", "lib.rs")
    if os.path.exists(hb):
        std_deps.append(("hashbrown", lib("hashbrown", hb, [("core", core), ("alloc", alloc)], "2021",
                                          ['feature="rustc-dep-of-std"', 'feature="nightly"',
                                           'feature="rustc-internal-api"', 'feature="core"',
                                           'feature="alloc"'])))
    lib("std", os.path.join(src, "std", "src", "lib.rs"), std_deps)
    proj = {"sysroot_src": src, "sysroot_project": {"sysroot_src": src, "crates": crates},
            "crates": [main_crate]}
    if sysroot:
        proj["sysroot"] = sysroot
    return proj


CONFIG = {
    "checkOnSave": False,
    "cargo": {"buildScripts": {"enable": False}, "autoreload": True},
    "procMacro": {"enable": False},
    "diagnostics": {"enable": False},
    "cachePriming": {"enable": True},
    "files": {"watcher": "client"},
    "completion": {"limit": LIMIT, "autoimport": {"enable": True},
                   "callable": {"snippets": "add_parentheses"},
                   "postfix": {"enable": True}, "privateEditable": {"enable": False}},
    "imports": {"granularity": {"group": "module"}, "prefix": "plain"},
    "lru": {"capacity": 64},
    "numThreads": 2,
}


class Analyzer:
    def __init__(self):
        self.lock = threading.Lock()          # one document, one request at a time
        self.wlock = threading.Lock()
        self.proc = None
        self.dir = None
        self.uri = None
        self.version = 0
        self.text = None
        self.next_id = 0
        self.pending: dict[int, dict] = {}
        self.ready = False
        self.failed = None
        self.starting = False
        self.started_at = 0.0

    # ------------------------------------------------------------ process
    def available(self) -> bool:
        return bool(RA)

    def start_async(self):
        if not RA or self.starting or (self.proc and self.proc.poll() is None):
            return
        self.starting = True
        threading.Thread(target=self._start, name="rust-analyzer", daemon=True).start()

    def _demote(self):
        if os.getuid() == 0:
            try:
                import pwd
                pw = pwd.getpwnam("nobody")
                os.setgroups([])
                os.setgid(pw.pw_gid)
                os.setuid(pw.pw_uid)
            except Exception:
                pass
        os.setsid()

    def _start(self):
        try:
            self._stop()
            sysroot = _sysroot()
            src = _src_dir(sysroot)
            self.dir = tempfile.mkdtemp(prefix="fp-ra-")
            main = os.path.join(self.dir, "main.rs")
            with open(main, "w") as f:
                f.write(ide_source(""))
            proj = project(main, src, sysroot)
            with open(os.path.join(self.dir, "rust-project.json"), "w") as f:
                json.dump(proj, f)
            if os.getuid() == 0:
                import pwd
                pw = pwd.getpwnam("nobody")
                for p in (self.dir, main, os.path.join(self.dir, "rust-project.json")):
                    os.chown(p, pw.pw_uid, pw.pw_gid)
            env = {"PATH": "/usr/bin:/bin:/usr/local/bin", "HOME": self.dir,
                   "XDG_CACHE_HOME": self.dir, "RA_LOG": "error"}
            self.proc = subprocess.Popen([RA], stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                                         stderr=subprocess.DEVNULL, cwd=self.dir, env=env,
                                         preexec_fn=self._demote)
            self.pending = {}
            self.ready = False
            self.text = None
            self.version = 0
            self.started_at = time.time()
            threading.Thread(target=self._reader, args=(self.proc,), daemon=True).start()
            root = "file://" + self.dir
            self.uri = "file://" + main
            self._call("initialize", {
                "processId": os.getpid(), "rootUri": root,
                "workspaceFolders": [{"uri": root, "name": "fp"}],
                "initializationOptions": CONFIG,
                "capabilities": {
                    "general": {"positionEncodings": ["utf-16"]},
                    "workspace": {"configuration": True},
                    "textDocument": {
                        "completion": {"completionItem": {
                            "snippetSupport": True, "documentationFormat": ["markdown", "plaintext"],
                            "labelDetailsSupport": True, "deprecatedSupport": True,
                            # without this rust-analyzer offers no auto-imports at all
                            "resolveSupport": {"properties": ["additionalTextEdits"]}}},
                        "hover": {"contentFormat": ["markdown", "plaintext"]},
                        "codeAction": {"codeActionLiteralSupport": {"codeActionKind": {"valueSet": [
                            "", "quickfix", "refactor", "refactor.extract", "refactor.inline",
                            "refactor.rewrite", "source"]}}},
                        "definition": {"linkSupport": True},
                        "signatureHelp": {"signatureInformation": {
                            "parameterInformation": {"labelOffsetSupport": True}}},
                    },
                    "window": {"workDoneProgress": False},
                },
            }, timeout=START_TIMEOUT)
            self._notify("initialized", {})
            self._sync("fn main() {\n    let v: Vec<i32> = Vec::new();\n    v.\n}\n")
            # rust-analyzer builds its crate graph before its file loader has
            # read the standard library, drops the crates whose files it has not
            # seen yet, and does not look again by itself. Touching
            # rust-project.json once the files are in makes it rebuild.
            pj = os.path.join(self.dir, "rust-project.json")
            deadline, bump = time.time() + START_TIMEOUT, 0
            while True:
                r = self._call("textDocument/completion", {
                    "textDocument": {"uri": self.uri}, "position": {"line": 2, "character": 6}},
                    timeout=START_TIMEOUT)
                items = (r or {}).get("items") if isinstance(r, dict) else r
                if items and any((i.get("label") or "").startswith("push") for i in items):
                    break
                if time.time() > deadline:
                    raise RuntimeError("the standard library did not load")
                time.sleep(1.5)
                bump += 1
                proj["crates"][-1]["env"] = {"FP_RELOAD": str(bump)}
                with open(pj, "w") as f:
                    json.dump(proj, f)
                self._notify("workspace/didChangeWatchedFiles",
                             {"changes": [{"uri": "file://" + pj, "type": 2}]})
            self.ready = True
            self.failed = None
        except Exception as e:                       # noqa: BLE001
            self.failed = "%s: %s" % (type(e).__name__, e)
            self._stop()
        finally:
            self.starting = False

    def _stop(self):
        p, self.proc = self.proc, None
        self.ready = False
        if p and p.poll() is None:
            try:
                p.kill()
                p.wait(timeout=5)
            except Exception:
                pass
        for req in list(self.pending.values()):
            req["event"].set()
        self.pending = {}
        if self.dir:
            shutil.rmtree(self.dir, ignore_errors=True)
            self.dir = None

    def _rss_mb(self) -> int:
        try:
            with open("/proc/%d/status" % self.proc.pid) as f:
                for line in f:
                    if line.startswith("VmRSS:"):
                        return int(line.split()[1]) >> 10
        except Exception:
            pass
        return 0

    # ------------------------------------------------------------ wire
    def _send(self, msg: dict):
        body = json.dumps(msg).encode()
        with self.wlock:
            p = self.proc
            if not p or p.poll() is not None:
                raise RuntimeError("rust-analyzer is not running")
            p.stdin.write(b"Content-Length: %d\r\n\r\n" % len(body) + body)
            p.stdin.flush()

    def _notify(self, method: str, params):
        self._send({"jsonrpc": "2.0", "method": method, "params": params})

    def _call(self, method: str, params, timeout: float):
        self.next_id += 1
        rid = self.next_id
        req = {"event": threading.Event(), "result": None, "error": None}
        self.pending[rid] = req
        self._send({"jsonrpc": "2.0", "id": rid, "method": method, "params": params})
        if not req["event"].wait(timeout):
            self.pending.pop(rid, None)
            try:
                self._notify("$/cancelRequest", {"id": rid})
            except Exception:
                pass
            raise TimeoutError(method)
        self.pending.pop(rid, None)
        if req["error"]:
            raise RuntimeError(req["error"].get("message") or str(req["error"]))
        return req["result"]

    def _reader(self, proc):
        out = proc.stdout
        try:
            while True:
                length = None
                while True:
                    line = out.readline()
                    if not line:
                        return
                    line = line.strip()
                    if not line:
                        break
                    if line.lower().startswith(b"content-length:"):
                        length = int(line.split(b":")[1])
                if length is None:
                    continue
                msg = json.loads(out.read(length))
                if "method" in msg and "id" in msg:          # a request from the server
                    if msg["method"] == "workspace/configuration":
                        res = [CONFIG.get((i.get("section") or "").replace("rust-analyzer.", ""), CONFIG)
                               if (i.get("section") or "") not in ("", "rust-analyzer") else CONFIG
                               for i in (msg.get("params") or {}).get("items") or [{}]]
                    else:
                        res = None
                    try:
                        self._send({"jsonrpc": "2.0", "id": msg["id"], "result": res})
                    except Exception:
                        return
                elif "id" in msg:
                    req = self.pending.get(msg["id"])
                    if req:
                        req["result"] = msg.get("result")
                        req["error"] = msg.get("error")
                        req["event"].set()
        finally:
            for req in list(self.pending.values()):
                req["event"].set()

    def _sync(self, text: str):
        if self.text is None:
            self.version = 1
            self._notify("textDocument/didOpen", {"textDocument": {
                "uri": self.uri, "languageId": "rust", "version": 1, "text": text}})
        elif text != self.text:
            self.version += 1
            self._notify("textDocument/didChange", {
                "textDocument": {"uri": self.uri, "version": self.version},
                "contentChanges": [{"text": text}]})
        self.text = text

    # ------------------------------------------------------------ API
    def status(self) -> dict:
        return {"available": bool(RA), "ready": self.ready, "starting": self.starting,
                "failed": self.failed}

    def _healthy(self) -> bool:
        if not self.proc or self.proc.poll() is not None:
            return False
        if self._rss_mb() > MAX_RSS_MB:
            return False
        return True

    def request(self, method: str, code: str, params: dict, timeout: float = 4.0):
        """Bring the document up to `code`, then ask; (result, None) or (None, why)."""
        if not RA:
            return None, "rust-analyzer is not installed"
        if not self.ready:
            if not self.starting and not self._healthy():
                self.start_async()
            return None, "rust-analyzer is starting"
        if not self._healthy():
            self.start_async()
            return None, "rust-analyzer is restarting"
        if not self.lock.acquire(timeout=timeout):
            return None, "busy"
        try:
            self._sync(ide_source(code))
            res = self._call(method, dict(params, textDocument={"uri": self.uri}), timeout)
            return res, None
        except TimeoutError:
            return None, "timed out"
        except Exception as e:                          # noqa: BLE001
            if not self._healthy():
                self.start_async()
            return None, str(e)
        finally:
            self.lock.release()

    def resolve(self, code: str, item: dict, timeout: float = 4.0):
        """completionItem/resolve: the `use` line an auto-imported name needs."""
        if not self.ready or not self._healthy():
            return None, "rust-analyzer is not ready"
        if not self.lock.acquire(timeout=timeout):
            return None, "busy"
        try:
            self._sync(ide_source(code))
            return self._call("completionItem/resolve", item, timeout), None
        except Exception as e:                          # noqa: BLE001
            return None, str(e)
        finally:
            self.lock.release()


def _pos(line: int, ch: int) -> dict:
    return {"line": int(line), "character": int(ch)}


def _edits(code: str, edits) -> list:
    """LSP TextEdits -> ours, keeping only those inside your code (not the
    runner's part rust-analyzer also sees)."""
    last = code.count("\n")
    out = []
    for e in edits or []:
        r = e.get("range") or {}
        st, en = r.get("start") or {}, r.get("end") or {}
        if st.get("line", 0) > last + 1 or en.get("line", 0) > last + 1:
            return []
        out.append({"from": [st["line"], st["character"]], "to": [en["line"], en["character"]],
                    "text": e.get("newText", "")})
    return out


def _plain_snippet(text: str) -> tuple[str, int | None]:
    """`push(${1:value})$0` -> ("push(value)", offset of the first stop)."""
    out, cursor, i = [], None, 0
    while i < len(text):
        c = text[i]
        if c == "\\" and i + 1 < len(text):
            out.append(text[i + 1])
            i += 2
            continue
        if c == "$":
            m = re.match(r"\$(\d+)|\$\{(\d+)(?::((?:\\.|[^}])*))?\}|\$\{(\d+)\|[^}]*\|\}", text[i:])
            if m:
                n = int(m.group(1) or m.group(2) or m.group(4))
                here = len("".join(out))
                if cursor is None or (n != 0 and cursor[0] == 0) or (n != 0 and n < cursor[0]):
                    cursor = (n, here)
                if m.group(3):
                    out.append(re.sub(r"\\(.)", r"\1", m.group(3)))
                i += m.end()
                continue
        out.append(c)
        i += 1
    s = "".join(out)
    return s, (cursor[1] if cursor else None)


KIND = {1: "text", 2: "method", 3: "fn", 4: "new", 5: "field", 6: "var", 7: "class", 8: "trait",
        9: "mod", 10: "property", 11: "unit", 12: "value", 13: "enum", 14: "keyword", 15: "snippet",
        16: "color", 17: "file", 18: "ref", 19: "folder", 20: "variant", 21: "const", 22: "struct",
        23: "event", 24: "op", 25: "type"}


def _doc(item: dict) -> str:
    d = item.get("documentation")
    if isinstance(d, dict):
        d = d.get("value")
    d = (d or "").strip()
    # the first paragraph is the useful part, without code fences
    para = re.split(r"\n\s*\n", d)[0] if d else ""
    return re.sub(r"```\w*", "", para).strip()[:400]


def completions(an: Analyzer, code: str, line: int, ch: int) -> dict:
    res, err = an.request("textDocument/completion", code, {"position": _pos(line, ch)})
    if res is None:
        return {"items": None, "error": err, "status": an.status()}
    items = res.get("items") if isinstance(res, dict) else res
    incomplete = bool(res.get("isIncomplete")) if isinstance(res, dict) else False
    out = []
    for it in items or []:
        te = it.get("textEdit") or {}
        rng = te.get("range") or te.get("replace") or te.get("insert")
        new = te.get("newText") if te else (it.get("insertText") or it.get("label"))
        if it.get("insertTextFormat") == 2:
            new, cur = _plain_snippet(new or "")
        else:
            cur = None
        extra = _edits(code, it.get("additionalTextEdits"))
        ld = it.get("labelDetails") or {}
        out.append({
            "label": it.get("label") or "",
            "kind": KIND.get(it.get("kind"), ""),
            "detail": (it.get("detail") or ld.get("description") or "")[:160],
            "labelDetail": (ld.get("detail") or "")[:80],
            "doc": _doc(it),
            "filter": it.get("filterText") or it.get("label") or "",
            "sort": it.get("sortText") or it.get("label") or "",
            "text": new or "",
            "cursor": cur,
            "from": [rng["start"]["line"], rng["start"]["character"]] if rng else None,
            "to": [rng["end"]["line"], rng["end"]["character"]] if rng else None,
            "edits": extra,
            "deprecated": bool(it.get("deprecated")),
            "preselect": bool(it.get("preselect")),
            # an auto-import: its `use` line comes from completionItem/resolve
            "resolve": it if it.get("data") and not it.get("additionalTextEdits") else None,
            "import": (ld.get("description") or "") if (ld.get("description") or "").startswith("use ") else "",
        })
    # rust-analyzer does not filter by what you typed; do it here, so the
    # few hundred names in scope don't push the one you want past the cut
    lines = code.split("\n")
    left = lines[line][:ch] if line < len(lines) else ""
    prefix = re.search(r"[A-Za-z_0-9]*$", left).group(0)
    if prefix and not prefix[0].isdigit():
        scored = []
        for it in out:
            sc = _match(prefix, it["filter"])
            if sc is not None:
                scored.append((sc, it["sort"], it))
        scored.sort(key=lambda x: (x[0], x[1], x[2]["label"].lower()))
        out = [x[2] for x in scored]
    else:
        out.sort(key=lambda x: (x["sort"], x["label"].lower()))
    return {"items": out[:SEND], "incomplete": incomplete or len(out) > SEND, "prefix": prefix}


def _match(prefix: str, name: str):
    """0 exact-case prefix, 1 any-case prefix, 2 word-start/fuzzy; None no match."""
    if name.startswith(prefix):
        return 0
    lp, ln = prefix.lower(), name.lower()
    if ln.startswith(lp):
        return 1
    j = 0
    for c in ln:
        if j < len(lp) and c == lp[j]:
            j += 1
    if j == len(lp) and ln[:1] == lp[:1]:
        return 2
    return None


def hover(an: Analyzer, code: str, line: int, ch: int) -> dict:
    res, err = an.request("textDocument/hover", code, {"position": _pos(line, ch)})
    if not res:
        return {"hover": None, "error": err}
    c = res.get("contents")
    if isinstance(c, dict):
        c = c.get("value")
    elif isinstance(c, list):
        c = "\n\n".join(x.get("value", "") if isinstance(x, dict) else str(x) for x in c)
    return {"hover": (c or "")[:4000]}


def signature(an: Analyzer, code: str, line: int, ch: int) -> dict:
    res, err = an.request("textDocument/signatureHelp", code, {"position": _pos(line, ch)})
    if not res or not res.get("signatures"):
        return {"signature": None, "error": err}
    s = res["signatures"][res.get("activeSignature") or 0]
    params = []
    for p in s.get("parameters") or []:
        lab = p.get("label")
        params.append(lab if isinstance(lab, list) else None)
    return {"signature": {"label": s.get("label") or "", "params": params,
                          "active": res.get("activeParameter", s.get("activeParameter")),
                          "doc": _doc(s)}}


def resolve(an: Analyzer, code: str, item: dict) -> dict:
    if not isinstance(item, dict):
        return {"edits": []}
    res, err = an.resolve(code, item)
    if not res:
        return {"edits": [], "error": err}
    return {"edits": _edits(code, res.get("additionalTextEdits"))}


def actions(an: Analyzer, code: str, line: int, ch: int, end_line=None, end_ch=None) -> dict:
    """rust-analyzer's assists and quick fixes at the cursor (or selection)."""
    rng = {"start": _pos(line, ch), "end": _pos(end_line if end_line is not None else line,
                                                end_ch if end_ch is not None else ch)}
    res, err = an.request("textDocument/codeAction", code,
                          {"range": rng, "context": {"diagnostics": [], "triggerKind": 1}})
    out = []
    for a in res or []:
        if a.get("disabled") or not a.get("edit"):
            continue
        ed = a["edit"]
        changes = []
        for uri, es in (ed.get("changes") or {}).items():
            if uri != an.uri:
                changes = None
                break
            changes += es
        for dc in ed.get("documentChanges") or []:
            if changes is None or (dc.get("textDocument") or {}).get("uri") != an.uri:
                changes = None
                break
            changes += dc.get("edits") or []
        if not changes:
            continue
        mine = _edits(code, changes)
        if mine:
            out.append({"title": a.get("title") or "", "kind": a.get("kind") or "", "edits": mine})
    out.sort(key=lambda x: (not x["kind"].startswith("quickfix"), x["kind"]))
    return {"actions": out[:30], "error": err if res is None else None}


def definition(an: Analyzer, code: str, line: int, ch: int) -> dict:
    res, err = an.request("textDocument/definition", code, {"position": _pos(line, ch)})
    if not res:
        return {"at": None, "error": err}
    loc = res[0] if isinstance(res, list) and res else res
    uri = loc.get("uri") or loc.get("targetUri")
    rng = loc.get("targetSelectionRange") or loc.get("range") or {}
    if uri != an.uri or not rng:
        return {"at": None, "external": True}
    st = rng["start"]
    if st["line"] > code.count("\n"):
        return {"at": None, "external": True}          # the runner's TreeNode / ListNode
    return {"at": [st["line"], st["character"]]}


ANALYZER = Analyzer()
