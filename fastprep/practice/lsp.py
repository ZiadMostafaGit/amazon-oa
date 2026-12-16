"""Language servers behind the editor: completion, hover, signatures,
definitions, quick fixes and diagnostics that know the real types.

One server process per language (rust-analyzer, gopls, jdtls, pyright),
started in the background when the site starts and kept warm. Each works on
one document in a private temp directory: your code as the runner will see it
(Go's and Java's line-1 prefix included), plus what the runner provides
(TreeNode, ListNode, ...) after it, so your line numbers are the editor's.
Only line 1 may differ, by the prefix the runner puts before your code; every
position going in or out is shifted by it (`shift`).

The servers only read code - nothing they are configured to do runs it - and
they run as their own user (IDE_UID) when the site is root: not `nobody`, whom
the sandbox runs your programs as with a cap on processes and threads that
jdtls's threads alone would use up. A request that takes too long gets
an empty answer; a server that hangs, dies or grows past MAX_RSS_MB is
replaced, and the editor uses its own completer meanwhile.

The per-language parts (workspace, settings, how the document is built) are
`Spec`s: rustide.py for Rust, idespecs.py for Go, Java and Python.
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

MAX_RSS_MB = 3072
IDE_UID = int(os.environ.get("FP_IDE_UID", "65532"))
SEND = 120                  # completion items sent to the editor, best first


def popen_args() -> dict:
    """Popen's own options for a server process: IDE_UID (when root), its own
    session. Not preexec_fn: running Python between fork and exec in a
    process with threads can deadlock (Python's docs say so), and this one
    always has threads."""
    args = {"start_new_session": True}
    if os.getuid() == 0:
        args.update(user=IDE_UID, group=IDE_UID, extra_groups=[])
    return args


def give_away(path: str):
    """Hand a work dir to IDE_UID (when root)."""
    if os.getuid() != 0:
        return
    for root, dirs, files in os.walk(path):
        for n in [root] + [os.path.join(root, x) for x in dirs + files]:
            os.chown(n, IDE_UID, IDE_UID)


class Spec:
    """What one language needs. Subclasses fill these in."""
    name = ""
    language_id = ""
    filename = "main.txt"
    root = ""                   # the workspace folder, under the work dir
    start_timeout = 120
    settle = 0.0                # seconds to wait for a second publish of the same version
    init_options: dict = {}

    def available(self) -> bool:
        return False

    def argv(self, workdir: str) -> list:
        raise NotImplementedError

    def env(self, workdir: str) -> dict:
        return {"PATH": "/usr/local/bin:/usr/bin:/bin", "HOME": workdir,
                "XDG_CACHE_HOME": os.path.join(workdir, ".cache")}

    def setup(self, workdir: str):
        """Write the workspace (everything but the document)."""

    def text(self, code: str) -> tuple[str, int]:
        """(the document for `code`, columns added before line 1)."""
        return code, 0

    def settings(self, section: str):
        return None

    def skip_action(self, title: str) -> bool:
        """Actions not worth offering (Javadoc stubs, @SuppressWarnings...)."""
        return False

    # a hint the server marks "unnecessary" (unused) shown as a warning
    unused_as_warning = False
    # an import the server adds inside the runner's line-1 prefix goes at the top
    imports_at_top = False

    def warm(self, srv: "Server"):
        """Block until the server answers for real (std loaded and indexed)."""
        probe = getattr(self, "probe", None)
        if not probe:
            return
        code, line, ch, want = probe
        deadline = time.time() + self.start_timeout
        while True:
            try:
                r = srv.call_at("textDocument/completion", code, line, ch, timeout=self.start_timeout)
            except TimeoutError:
                r = None
            items = (r or {}).get("items") if isinstance(r, dict) else r
            if items and any((i.get("label") or "").startswith(want) for i in items):
                return
            if time.time() > deadline:
                raise RuntimeError("%s did not finish loading" % self.name)
            time.sleep(1.0)


CAPABILITIES = {
    "general": {"positionEncodings": ["utf-16"]},
    "workspace": {"configuration": True, "workspaceFolders": True,
                  "didChangeWatchedFiles": {"dynamicRegistration": False}},
    "textDocument": {
        "synchronization": {"didSave": False},
        "completion": {"completionItem": {
            "snippetSupport": True, "documentationFormat": ["markdown", "plaintext"],
            "labelDetailsSupport": True, "deprecatedSupport": True, "insertReplaceSupport": False,
            # without this rust-analyzer offers no auto-imports at all
            "resolveSupport": {"properties": ["additionalTextEdits"]}},
            "contextSupport": True},
        "hover": {"contentFormat": ["markdown", "plaintext"]},
        "signatureHelp": {"signatureInformation": {
            "documentationFormat": ["markdown", "plaintext"],
            "parameterInformation": {"labelOffsetSupport": True}}},
        "codeAction": {"codeActionLiteralSupport": {"codeActionKind": {"valueSet": [
            "", "quickfix", "refactor", "refactor.extract", "refactor.inline",
            "refactor.rewrite", "source"]}},
            "resolveSupport": {"properties": ["edit"]}, "dataSupport": True},
        "definition": {"linkSupport": True},
        "publishDiagnostics": {"relatedInformation": True, "versionSupport": True,
                               "tagSupport": {"valueSet": [1, 2]}},
    },
    "window": {"workDoneProgress": False},
}


class Server:
    def __init__(self, spec: Spec):
        self.spec = spec
        self.lock = threading.Lock()          # one document, one request at a time
        self.wlock = threading.Lock()
        self.proc = None
        self.dir = None
        self.uri = None
        self.version = 0
        self.text = None
        self.shift = 0
        self.next_id = 0
        self.timeouts = 0
        self.pending: dict[int, dict] = {}
        self.ready = False
        self.failed = None
        self.starting = False
        self.synced_at = 0.0
        self.diag = {"version": -1, "at": 0.0, "items": []}
        self.diag_cv = threading.Condition()

    # ------------------------------------------------------------ process
    def start_async(self):
        if not self.spec.available() or self.starting:
            return
        if self.proc and self.proc.poll() is None and self.timeouts < 3:
            return
        self.starting = True
        threading.Thread(target=self._start, name="lsp-" + self.spec.name, daemon=True).start()

    def _start(self):
        try:
            self._stop()
            self.dir = tempfile.mkdtemp(prefix="fp-%s-" % self.spec.name)
            self.spec.setup(self.dir)
            path = os.path.join(self.dir, self.spec.filename)
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "w") as f:
                f.write(self.spec.text("")[0])
            give_away(self.dir)
            self.proc = subprocess.Popen(self.spec.argv(self.dir), stdin=subprocess.PIPE,
                                         stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                         cwd=self.dir, env=self.spec.env(self.dir),
                                         **popen_args())
            self.pending = {}
            self.ready = False
            self.text = None
            self.version = 0
            threading.Thread(target=self._reader, args=(self.proc,), daemon=True).start()
            root = "file://" + os.path.join(self.dir, self.spec.root).rstrip("/")
            self.uri = "file://" + path
            self._call("initialize", {
                # no parent pid: a server running as another user can't signal ours,
                # and pyright's watchdog takes that for a dead parent and quits
                "processId": None, "rootUri": root, "rootPath": root[len("file://"):],
                "workspaceFolders": [{"uri": root, "name": "fp"}],
                "initializationOptions": self.spec.init_options,
                "capabilities": CAPABILITIES,
            }, timeout=self.spec.start_timeout)
            self._notify("initialized", {})
            self._sync(self.spec.text("")[0])
            self.spec.warm(self)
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
                os.killpg(p.pid, 9)
            except Exception:
                try:
                    p.kill()
                except Exception:
                    pass
            try:
                p.wait(timeout=5)
            except Exception:
                pass
        for req in list(self.pending.values()):
            req["event"].set()
        self.pending = {}
        if self.dir:
            shutil.rmtree(self.dir, ignore_errors=True)
            self.dir = None

    def rss_mb(self) -> int:
        """The server's memory, children included (jdtls is a JVM under python)."""
        if not self.proc:
            return 0
        total = 0
        try:
            pids = [self.proc.pid]
            for pid in os.listdir("/proc"):
                if pid.isdigit():
                    try:
                        with open("/proc/%s/stat" % pid) as f:
                            st = f.read().rsplit(")", 1)[1].split()
                        if int(st[3]) == self.proc.pid or int(st[4]) == self.proc.pid:
                            pids.append(int(pid))
                    except Exception:
                        pass
            for pid in set(pids):
                with open("/proc/%d/status" % pid) as f:
                    for line in f:
                        if line.startswith("VmRSS:"):
                            total += int(line.split()[1]) >> 10
        except Exception:
            pass
        return total

    # ------------------------------------------------------------ wire
    def _send(self, msg: dict):
        body = json.dumps(msg).encode()
        with self.wlock:
            p = self.proc
            if not p or p.poll() is not None:
                raise RuntimeError("%s is not running" % self.spec.name)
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
            self.timeouts += 1
            if self.timeouts >= 3 and self.ready:
                self.failed = "stopped answering"
                self.start_async()
            raise TimeoutError(method)
        self.timeouts = 0
        self.pending.pop(rid, None)
        if req["error"]:
            raise RuntimeError(req["error"].get("message") or str(req["error"]))
        return req["result"]

    def _answer(self, msg: dict):
        method = msg["method"]
        if method == "workspace/configuration":
            return [self.spec.settings(i.get("section") or "")
                    for i in (msg.get("params") or {}).get("items") or [{}]]
        if method == "workspace/workspaceFolders":
            return [{"uri": "file://" + (self.dir or "/"), "name": "fp"}]
        if method == "workspace/applyEdit":
            return {"applied": False}
        return None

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
                    try:
                        self._send({"jsonrpc": "2.0", "id": msg["id"], "result": self._answer(msg)})
                    except Exception:
                        return
                elif "method" in msg:
                    if msg["method"] == "textDocument/publishDiagnostics":
                        p = msg.get("params") or {}
                        if p.get("uri") == self.uri:
                            with self.diag_cv:
                                v = p.get("version")
                                self.diag = {"version": v if v is not None else None, "at": time.time(),
                                             "items": p.get("diagnostics") or []}
                                self.diag_cv.notify_all()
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
                "uri": self.uri, "languageId": self.spec.language_id, "version": 1, "text": text}})
            self.synced_at = time.time()
        elif text != self.text:
            self.version += 1
            self._notify("textDocument/didChange", {
                "textDocument": {"uri": self.uri, "version": self.version},
                "contentChanges": [{"text": text}]})
            self.synced_at = time.time()
        self.text = text

    def call_at(self, method: str, code: str, line: int, ch: int, timeout: float):
        """Used while warming up: sync the plain text and ask at a position."""
        self._sync(code)
        params = {"textDocument": {"uri": self.uri}, "position": {"line": line, "character": ch}}
        if method == "textDocument/completion":
            params["context"] = {"triggerKind": 1}
        return self._call(method, params, timeout)

    # ------------------------------------------------------------ API
    def status(self) -> dict:
        return {"language": self.spec.name, "available": self.spec.available(), "ready": self.ready,
                "starting": self.starting, "failed": self.failed}

    def healthy(self) -> bool:
        if not self.proc or self.proc.poll() is not None:
            return False
        if self.rss_mb() > MAX_RSS_MB:
            return False
        return True

    def _gate(self):
        if not self.spec.available():
            return "%s's language server is not installed" % self.spec.name
        if not self.ready:
            if not self.starting and not self.healthy():
                self.start_async()
            return "the %s language server is starting" % self.spec.name
        if not self.healthy():
            self.start_async()
            return "the %s language server is restarting" % self.spec.name
        return None

    def sync_code(self, code: str):
        text, shift = self.spec.text(code)
        self._sync(text)
        self.shift = shift

    def request(self, method: str, code: str, params: dict, timeout: float = 4.0, at=None):
        """Bring the document up to `code`, then ask. `at` = (line, ch) in your
        coordinates becomes params["position"]. -> (result, None) or (None, why)."""
        why = self._gate()
        if why:
            return None, why
        if not self.lock.acquire(timeout=timeout):
            return None, "busy"
        try:
            self.sync_code(code)
            if at is not None:
                params = dict(params, position=self.to_srv(*at))
            res = self._call(method, dict(params, textDocument={"uri": self.uri}), timeout)
            return res, None
        except TimeoutError:
            return None, "timed out"
        except Exception as e:                          # noqa: BLE001
            if not self.healthy():
                self.start_async()
            return None, str(e)
        finally:
            self.lock.release()

    def raw(self, method: str, code: str, params, timeout: float = 4.0):
        """A request whose params are not about the document (resolve)."""
        why = self._gate()
        if why:
            return None, why
        if not self.lock.acquire(timeout=timeout):
            return None, "busy"
        try:
            self.sync_code(code)
            return self._call(method, params, timeout), None
        except Exception as e:                          # noqa: BLE001
            return None, str(e)
        finally:
            self.lock.release()

    def diagnostics(self, code: str, timeout: float = 4.0):
        """What the server publishes for `code` (raw LSP diagnostics, its
        coordinates). None when it isn't up or doesn't answer in time."""
        if self._gate():
            return None
        if not self.lock.acquire(timeout=timeout):
            return None
        try:
            self.sync_code(code)
            target, since = self.version, self.synced_at
        except Exception:
            return None
        finally:
            self.lock.release()
        return self.wait_diagnostics(target, since, timeout)

    def wait_diagnostics(self, target: int, since: float, timeout: float):
        """The diagnostics for document version `target`. Some servers publish
        a version more than once (gopls: type errors, then its analyzers), so
        after the first, wait `spec.settle` seconds for more."""
        deadline = time.time() + timeout
        got = None
        with self.diag_cv:
            while True:
                d = self.diag
                if self.version != target:
                    return list(d["items"]) if got else None      # the text moved on
                if d["version"] == target or (d["version"] is None and d["at"] >= since):
                    if got is None:
                        got = d["at"]
                        deadline = min(deadline, time.time() + self.spec.settle)
                    elif d["at"] > got:
                        got = d["at"]
                if time.time() >= deadline:
                    return list(d["items"]) if got else None
                self.diag_cv.wait(max(0.01, deadline - time.time()))

    # ------------------------------------------------------------ coordinates
    def to_srv(self, line: int, ch: int) -> dict:
        line, ch = int(line), int(ch)
        return {"line": line, "character": ch + (self.shift if line == 0 else 0)}

    def from_srv(self, pos: dict, code: str):
        """Server position -> [line, ch] in your code, or None outside it."""
        line, ch = pos.get("line", 0), pos.get("character", 0)
        if line > code.count("\n"):
            return None                                   # the runner's part after your code
        if line == 0:
            ch -= self.shift
            if ch < 0:
                return None                               # the runner's prefix on line 1
        return [line, ch]

    def edits(self, code: str, edits) -> list:
        """LSP TextEdits -> ours; [] if any of them touches what isn't yours."""
        out = []
        for e in edits or []:
            r = e.get("range") or {}
            a = self.from_srv(r.get("start") or {}, code)
            b = self.from_srv(r.get("end") or {}, code)
            if a is None or b is None:
                end = r.get("end") or {}
                # an insertion just after the runner's prefix on line 1 (an import)
                if a is None and r.get("start") == end and end.get("line") == 0 \
                        and end.get("character") == self.shift:
                    a = b = [0, 0]
                # an import added among the runner's (Java's line-1 imports):
                # yours goes at the top instead
                elif self.spec.imports_at_top and a is None and end.get("line") == 0 \
                        and end.get("character", 0) <= self.shift \
                        and re.search(r"\bimport\s+(static\s+)?[\w.*]+;", e.get("newText", "")):
                    prefix = (self.text or "").split("\n", 1)[0][:self.shift]
                    for imp in re.findall(r"\bimport\s+(?:static\s+)?[\w.*]+;", e["newText"]):
                        if imp not in prefix and imp not in code:     # the runner's, or already yours
                            out.append({"from": [0, 0], "to": [0, 0], "text": imp + "\n"})
                    continue
                elif b is None and a is not None and (r.get("end") or {}).get("line", 0) == code.count("\n") + 1 \
                        and (r.get("end") or {}).get("character", 0) == 0:
                    b = [code.count("\n"), len(code.split("\n")[-1])]
                else:
                    return []
            out.append({"from": a, "to": b, "text": e.get("newText", "")})
        return out


# ---------------------------------------------------------------------------
# answers in the editor's terms
# ---------------------------------------------------------------------------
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


_CALL_SNIPPET = re.compile(r"^([\w$.<>]+)\((\$\{\d+(?::[^}]*)?\}(?:,\s*\$\{\d+(?::[^}]*)?\})*)?\)(;?)(?:\$0)?$")

KIND = {1: "text", 2: "method", 3: "fn", 4: "new", 5: "field", 6: "var", 7: "class", 8: "trait",
        9: "mod", 10: "property", 11: "unit", 12: "value", 13: "enum", 14: "keyword", 15: "snippet",
        16: "color", 17: "file", 18: "ref", 19: "folder", 20: "variant", 21: "const", 22: "struct",
        23: "event", 24: "op", 25: "type"}


def _doc(item: dict) -> str:
    d = item.get("documentation")
    if isinstance(d, dict):
        d = d.get("value")
    d = (d or "").strip()
    para = re.split(r"\n\s*\n", d)[0] if d else ""
    return re.sub(r"```\w*", "", para).strip()[:400]


def _match(prefix: str, name: str):
    """0 exact-case prefix, 1 any-case prefix, 2 subsequence; None no match."""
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


def completions(srv: Server, code: str, line: int, ch: int) -> dict:
    res, err = srv.request("textDocument/completion", code,
                           {"context": {"triggerKind": 1}}, at=(line, ch))
    if res is None:
        return {"items": None, "error": err, "status": srv.status()}
    items = res.get("items") if isinstance(res, dict) else res
    incomplete = bool(res.get("isIncomplete")) if isinstance(res, dict) else False
    out = []
    for it in items or []:
        te = it.get("textEdit") or {}
        rng = te.get("range") or te.get("replace") or te.get("insert")
        new = te.get("newText") if te else (it.get("insertText") or it.get("label"))
        if it.get("insertTextFormat") == 2:
            # a call with its parameter names filled in: just the parentheses,
            # the cursor inside (the signature shows what goes there)
            call = _CALL_SNIPPET.match(new or "")
            if call:
                new = "%s(%s)%s" % (call.group(1), "$1" if call.group(2) else "", call.group(3) or "")
            new, cur = _plain_snippet(new or "")
        else:
            cur = None
        a = srv.from_srv(rng["start"], code) if rng else None
        b = srv.from_srv(rng["end"], code) if rng else None
        ld = it.get("labelDetails") or {}
        desc = ld.get("description") or ""
        out.append({
            "label": it.get("label") or "",
            "kind": KIND.get(it.get("kind"), ""),
            "detail": (it.get("detail") or desc or "")[:160],
            "labelDetail": (ld.get("detail") or "")[:80],
            "doc": _doc(it),
            "filter": it.get("filterText") or it.get("label") or "",
            "sort": it.get("sortText") or it.get("label") or "",
            "text": new or "",
            "cursor": cur,
            "from": a, "to": b,
            "edits": srv.edits(code, it.get("additionalTextEdits")),
            "deprecated": bool(it.get("deprecated")) or 1 in (it.get("tags") or []),
            # an auto-import: its import line comes from completionItem/resolve
            "resolve": it if it.get("data") is not None and not it.get("additionalTextEdits") else None,
            "import": desc if desc.startswith(("use ", "import ", "from ")) else "",
        })
    # most servers leave filtering by what you typed to the client; do it here
    # so the few hundred names in scope don't push the one you want past the cut
    lines = code.split("\n")
    left = lines[line][:ch] if line < len(lines) else ""
    prefix = re.search(r"[A-Za-z_0-9]*$", left).group(0)
    if prefix and not prefix[0].isdigit():
        scored = []
        for it in out:
            sc = _match(prefix, it["filter"])
            if sc is not None:
                scored.append((sc, it["sort"], len(it["filter"]), it))
        scored.sort(key=lambda x: (x[0], x[1], x[2], x[3]["label"]))
        out = [x[3] for x in scored]
    else:
        out.sort(key=lambda x: (x["sort"], len(x["filter"]), x["label"]))
    return {"items": out[:SEND], "incomplete": incomplete or len(out) > SEND, "prefix": prefix}


def resolve(srv: Server, code: str, item) -> dict:
    """A completion item's import edits, signature and docs."""
    if not isinstance(item, dict):
        return {"edits": []}
    res, err = srv.raw("completionItem/resolve", code, item)
    if not res:
        return {"edits": [], "error": err}
    return {"edits": srv.edits(code, res.get("additionalTextEdits")),
            "detail": (res.get("detail") or "")[:300], "doc": _doc(res)}


def _markup(c) -> str:
    if isinstance(c, dict):
        return c.get("value") or ""
    if isinstance(c, list):
        return "\n\n".join(x.get("value", "") if isinstance(x, dict) else
                           "```\n%s\n```" % x for x in c)
    return c or ""


def hover(srv: Server, code: str, line: int, ch: int) -> dict:
    res, err = srv.request("textDocument/hover", code, {}, at=(line, ch))
    if not res:
        return {"hover": None, "error": err}
    return {"hover": _markup(res.get("contents"))[:4000]}


def signature(srv: Server, code: str, line: int, ch: int) -> dict:
    res, err = srv.request("textDocument/signatureHelp", code, {}, at=(line, ch))
    if not res or not res.get("signatures"):
        return {"signature": None, "error": err}
    s = res["signatures"][res.get("activeSignature") or 0]
    label = s.get("label") or ""
    params = []
    for p in s.get("parameters") or []:
        lab = p.get("label")
        if isinstance(lab, list):
            params.append(lab)
        elif isinstance(lab, str) and lab in label:
            k = label.index(lab)
            params.append([k, k + len(lab)])
        else:
            params.append(None)
    active = s.get("activeParameter", res.get("activeParameter"))
    return {"signature": {"label": label, "params": params, "active": active,
                          "doc": _doc(s)}}


def _workspace_edit(srv: Server, code: str, ed: dict):
    changes = []
    for uri, es in (ed.get("changes") or {}).items():
        if uri != srv.uri:
            return None
        changes += es
    for dc in ed.get("documentChanges") or []:
        if (dc.get("textDocument") or {}).get("uri") != srv.uri:
            return None
        changes += dc.get("edits") or []
    return srv.edits(code, changes) if changes else None


def actions(srv: Server, code: str, line: int, ch: int, end_line=None, end_ch=None) -> dict:
    """Quick fixes for the diagnostics here, and the server's refactorings."""
    if srv._gate():
        return {"actions": [], "error": srv._gate()}
    # the server's own diagnostics for this text: its quick fixes hang off them
    if not srv.lock.acquire(timeout=4):
        return {"actions": [], "error": "busy"}
    try:
        srv.sync_code(code)
        target, since = srv.version, srv.synced_at
    except Exception as e:                              # noqa: BLE001
        return {"actions": [], "error": str(e)}
    finally:
        srv.lock.release()
    diags = srv.wait_diagnostics(target, since, 1.5) or []
    a = srv.to_srv(line, ch)
    b = srv.to_srv(end_line if end_line is not None else line, end_ch if end_ch is not None else ch)
    near = [d for d in diags
            if d["range"]["start"]["line"] <= b["line"] and d["range"]["end"]["line"] >= a["line"]]
    res, err = srv.request("textDocument/codeAction", code,
                           {"range": {"start": a, "end": b},
                            "context": {"diagnostics": near, "triggerKind": 1}})
    out = []
    t_end = time.time() + 3
    for act in res or []:
        if act.get("disabled"):
            continue
        ed = act.get("edit")
        cmd = act.get("command")
        if isinstance(cmd, dict) and cmd.get("command") == "java.apply.workspaceEdit":
            ed = (cmd.get("arguments") or [None])[0]
        elif "command" in act and isinstance(act.get("command"), str) and act["command"] == "java.apply.workspaceEdit":
            ed = (act.get("arguments") or [None])[0]
        if not ed and act.get("data") is not None and time.time() < t_end:
            r, _ = srv.raw("codeAction/resolve", code, act, timeout=1.5)
            ed = (r or {}).get("edit")
        if not ed:
            continue
        mine = _workspace_edit(srv, code, ed)
        if mine and not srv.spec.skip_action(act.get("title") or ""):
            out.append({"title": act.get("title") or "", "kind": act.get("kind") or "", "edits": mine})
    out.sort(key=lambda x: (not x["kind"].startswith("quickfix"), x["kind"]))
    return {"actions": out[:30], "error": err if res is None else None}


def definition(srv: Server, code: str, line: int, ch: int) -> dict:
    res, err = srv.request("textDocument/definition", code, {}, at=(line, ch))
    if not res:
        return {"at": None, "error": err}
    loc = res[0] if isinstance(res, list) and res else res
    if not isinstance(loc, dict):
        return {"at": None}
    uri = loc.get("uri") or loc.get("targetUri")
    rng = loc.get("targetSelectionRange") or loc.get("range") or {}
    if uri != srv.uri or not rng:
        return {"at": None, "external": True}
    at = srv.from_srv(rng["start"], code)
    return {"at": at} if at else {"at": None, "external": True}


SEVERITY = {1: "error", 2: "warning", 3: "info", 4: "hint"}


def diagnostics(srv: Server, code: str, timeout: float = 4.0, keep=("error", "warning", "info")) -> list | None:
    """The server's diagnostics in the editor's terms (None: none in time)."""
    raw = srv.diagnostics(code, timeout)
    if raw is None:
        return None
    out = []
    for d in raw:
        sev = SEVERITY.get(d.get("severity") or 1, "error")
        if 1 in (d.get("tags") or []) and sev in ("hint", "info"):
            if not srv.spec.unused_as_warning:
                continue
            sev = "warning"
        if sev not in keep:
            continue
        a = srv.from_srv(d["range"]["start"], code)
        b = srv.from_srv(d["range"]["end"], code) or a
        if a is None:
            if d["range"]["start"].get("line", 0) == 0 and sev == "error":
                a = b = [0, 0]                       # about the runner's prefix: still yours
            else:
                continue
        msg = d.get("message") or ""
        rel = []
        for r in d.get("relatedInformation") or []:
            loc = r.get("location") or {}
            if loc.get("uri") == srv.uri:
                p = srv.from_srv(loc["range"]["start"], code)
                if p:
                    rel.append("line %d: %s" % (p[0] + 1, r.get("message") or ""))
        if rel:
            msg += "\n" + "\n".join(rel[:4])
        code_ = d.get("code")
        if isinstance(code_, dict):
            code_ = code_.get("value")
        out.append({"line": a[0] + 1, "col": a[1] + 1, "endLine": b[0] + 1, "endCol": b[1] + 1,
                    "severity": "warning" if sev == "info" else sev, "message": msg,
                    "source": d.get("source") or srv.spec.name, "lint": str(code_ or "")})
    return out


# ---------------------------------------------------------------------------
# the servers
# ---------------------------------------------------------------------------
SERVERS: dict[str, Server] = {}


def register(spec: Spec) -> Server:
    srv = Server(spec)
    SERVERS[spec.name] = srv
    return srv


def get(lang: str) -> Server | None:
    return SERVERS.get(lang)


def start_all():
    if os.environ.get("FP_IDE", "1") == "0":
        return
    for srv in SERVERS.values():
        if srv.spec.available():
            srv.start_async()
