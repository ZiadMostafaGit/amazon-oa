"""Go: compile in the sandbox, run every case in one process,
judge in Python with the same comparison code as Python and C++.

    run(lang, code, cases, detail)    the judged run (Run tests / Submit)
    check(lang, code, detail)         compiler diagnostics for the editor
    script(lang, code)                Run code: your own main()
    fuzz(lang, code, ref, detail, cases)   random tests against the reference

The per-language bits (files, compiler flags, memory) are in LANGS; the
language module (golang.py) knows the types and builds the sources.
"""

from __future__ import annotations

import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import tempfile
import threading
import time

import cpp
import lsp
import parsing
import runner


def _which(*names):
    for n in names:
        p = shutil.which(n)
        if p:
            return os.path.realpath(p)
    return None


# where the sandbox sees a library prepared on this machine
GO_BOX = "/fp-gostd"


def _go_importcfg() -> str:
    """The list of packages by the paths the compiler will see: a library
    prepared on this machine is mounted at GO_BOX inside bubblewrap."""
    if GO_BOX in runner.EXTRA_RO and runner.sandbox_kind().startswith("bubblewrap"):
        return GO_BOX + "/importcfg.box"
    return GO_IMPORTCFG


def _go_home(goroot: str) -> str:
    """Where this machine's own copy of the prepared library goes: one folder
    per Go version, so an upgrade of Go prepares it again."""
    try:
        with open(os.path.join(goroot, "VERSION")) as f:
            version = f.readline().strip()
    except OSError:
        version = "go"
    base = os.environ.get("XDG_CACHE_HOME") or os.path.join(os.path.expanduser("~"), ".cache")
    return os.path.join(base, "fp-gostd", re.sub(r"[^\w.+-]", "_", version) or "go")


def prepare_go(say=print) -> bool:
    """Outside the Docker image nothing has compiled Go's standard library for
    the runner, and Go would be read only. Where Go itself is installed, do
    that once, as the Dockerfile does. True when Go can run."""
    global GOROOT, GO_COMPILE, GO_LINK, GO_IMPORTCFG, HAS_GO
    go = _which("go")
    if HAS_GO or not go or not os.path.exists(GO_COMPILE) or os.environ.get("FP_GO_IMPORTCFG"):
        return HAS_GO
    home = _go_home(GOROOT)
    say("  go        preparing the standard library, once (about a minute)")
    os.makedirs(os.path.dirname(home), exist_ok=True)
    tmp = tempfile.mkdtemp(prefix=".new-", dir=os.path.dirname(home))
    try:
        env = dict(os.environ, CGO_ENABLED="0", GOCACHE=os.path.join(tmp, "build"), GOFLAGS="",
                   GOTOOLCHAIN="local", GOWORK="off", GO111MODULE="on")
        out = subprocess.run([go, "list", "-export", "-f", "{{if .Export}}{{.ImportPath}}={{.Export}}{{end}}", "std"],
                             cwd=tmp, env=env, capture_output=True, text=True, timeout=900, check=True).stdout
        lib, names = os.path.join(tmp, "lib"), []
        for line in out.splitlines():
            name, _, built = line.partition("=")
            if built:
                to = os.path.join(lib, "pkg", name + ".a")
                os.makedirs(os.path.dirname(to), exist_ok=True)
                shutil.copyfile(built, to)
                names.append(name)
        for cfg, at in (("importcfg", home), ("importcfg.box", GO_BOX)):
            with open(os.path.join(lib, cfg), "w") as f:
                f.writelines("packagefile %s=%s/pkg/%s.a\n" % (n, at, n) for n in names)
        if not os.path.exists(home):
            os.rename(lib, home)
    except (OSError, subprocess.SubprocessError) as e:
        say("  go        could not prepare it, so Go stays read only: %s"
            % ((getattr(e, "stderr", None) or str(e)).strip()[-300:]))
        return False
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    GOROOT, GO_COMPILE, GO_LINK, GO_IMPORTCFG, HAS_GO = _go_tools()
    LANGS["go"] = _go_cfg()
    return HAS_GO


def _go_tools():
    """The Go compiler and linker, called directly against the precompiled
    standard library (FP_GO_IMPORTCFG, built into the image) - no go command,
    so no build cache that one run could leave behind for the next."""
    goroot = os.environ.get("FP_GOROOT") or ""
    if not goroot:
        go = _which("go")
        if go:
            goroot = os.path.dirname(os.path.dirname(go))
    tooldir = os.path.join(goroot, "pkg", "tool", "linux_amd64") if goroot else ""
    cfg = os.environ.get("FP_GO_IMPORTCFG") or "/usr/local/share/fp-gostd/importcfg"
    if goroot and not os.path.exists(cfg):
        cfg = os.path.join(_go_home(goroot), "importcfg")
        if os.path.exists(cfg):
            runner.EXTRA_RO[GO_BOX] = os.path.dirname(cfg)
    tools = [os.path.join(tooldir, t) for t in ("compile", "link")]
    ok = bool(goroot) and all(os.path.exists(t) for t in tools) and os.path.exists(cfg)
    return goroot, tools[0], tools[1], cfg, ok


GOROOT, GO_COMPILE, GO_LINK, GO_IMPORTCFG, HAS_GO = _go_tools()

COMPILE_TIMEOUT = 30
RUN_TIMEOUT = 8

def _preamble(mem_bytes: int) -> str:
    p = runner.LIMIT_PREAMBLE.replace("(getattr(_r, 'RLIMIT_NPROC', None), 256)", "(None, 0)")
    p = p.replace("(_r.RLIMIT_AS, %d)" % runner.MEMORY_BYTES, "(_r.RLIMIT_AS, %d)" % mem_bytes)
    assert p != runner.LIMIT_PREAMBLE
    return p


def _go_cfg():
    def base():
        return [GO_COMPILE, "-p", "main", "-importcfg", _go_importcfg(), "-pack", "-complete"]
    return {
        "label": "Go", "runnable": HAS_GO,
        "compile": lambda names: [base() + ["-o", "main.a"] + names,
                                  [GO_LINK, "-s", "-w", "-importcfg", _go_importcfg(), "-o", "main", "main.a"]],
        "check": lambda names: base() + ["-e", "-o", "chk.a"] + names,
        "run": lambda main=None: ["./main"],
        # goroutines run on OS threads, which count against RLIMIT_NPROC
        "mem": 2 << 30, "nproc": 256, "stackMB": None, "runMemMB": runner.MEMORY_BYTES >> 20,
        "env": {"PATH": "/usr/bin:/bin", "GOROOT": GOROOT, "GOMAXPROCS": "4"},
    }


LANGS = {"go": _go_cfg()}


def module(lang: str):
    import golang
    return {"go": golang}[lang]


def runnable(lang: str) -> bool:
    return LANGS[lang]["runnable"]


def _child(lang: str, files: dict, mode: str, cases=None, tag="", main=None,
           compile_timeout=COMPILE_TIMEOUT, run_timeout=RUN_TIMEOUT) -> dict:
    cfg = LANGS[lang]
    names = sorted(n for n in files if n.endswith(".go"))
    run_argv = cfg["run"](main) if main else cfg["run"]()
    payload = {"files": files, "mode": mode, "compile": cfg["compile"](names),
               "check": cfg["check"](names), "run": run_argv,
               "cases": cases or [], "caseTag": tag, "maxOutput": runner.MAX_OUTPUT,
               "compileTimeout": compile_timeout, "runTimeout": run_timeout,
               "nproc": cfg["nproc"], "stackMB": cfg["stackMB"], "env": cfg["env"],
               # back under the normal memory limit before the program itself starts
               "runMemBytes": (cfg["runMemMB"] << 20) if cfg.get("runMemMB") else None}
    return runner._run_child(runner._harness("compiled"), payload,
                             wall=compile_timeout + run_timeout + 8,
                             preamble=_preamble(cfg["mem"]))


# --------------------------------------------------------------------------
# output parsing: result lines, and per-case output between markers
# --------------------------------------------------------------------------
def parse_cases(stdout: str, nonce: str) -> tuple[dict, str]:
    tag, start = "#---CASE:%s:" % nonce, "#---START:%s:" % nonce
    found, rest, cur, buf = {}, [], None, []
    for line in stdout.split("\n"):
        if line.startswith(start):
            if cur is not None:              # a case that never finished
                rest.extend(buf)
            cur, buf = line[len(start):].partition("---")[0], []
            continue
        if line.startswith(tag):
            head, _, body = line[len(tag):].partition("---")
            try:
                res = json.loads(body)
                if "stdout" not in res:
                    text = "\n".join(buf)
                    res["stdout"] = text[1:] if text.startswith("\n") else text
                found[int(head)] = res
            except (ValueError, json.JSONDecodeError):
                pass
            cur, buf = None, []
            continue
        (buf if cur is not None else rest).append(line)
    if cur is not None:
        rest.extend(buf)
    return found, "\n".join(rest).strip()


def _hint(lang: str, detail: dict) -> str:
    mod = module(lang)
    fname = mod.signature(detail)[0]
    head = [l.strip() for l in mod.starter(detail).splitlines()
            if re.search(r"\b%s\s*\(" % re.escape(fname), l)]
    call = "%s(...)" % fname
    return ("The runner calls %s with these arguments:\n    %s\n"
            "Keep that name and those parameter types.\n\n" % (call, head[0] if head else fname))


def _clean_compile_error(lang: str, text: str, code: str = "") -> str:
    """Go: line-1 columns as you see them (the runner's package line is there)."""
    if lang == "go":
        import golang
        return golang.clean_errors(text, code)
    return text


def run(lang: str, code: str, cases: list, detail: dict) -> dict:
    mod = module(lang)
    if len(code) > runner.MAX_CODE:
        return {"error": "the editor holds more than %d characters" % runner.MAX_CODE}
    good, bad = [], []
    for c in cases:
        try:
            cpp.encode_case(c)
            good.append(c)
        except Exception as e:
            bad.append({"id": c.get("id"), "ok": False,
                        "error": "could not parse this example's input: %s" % e})
    nonce = secrets.token_hex(8)
    raw = _child(lang, mod.files(code, detail, nonce), "judge",
                 cases=[cpp.encode_case(c) for c in good], tag="#---CASE:%s:" % nonce)
    if "compileError" in raw:
        text = _clean_compile_error(lang, raw["compileError"], code)
        if "main.go" in text:
            text = _hint(lang, detail) + text
        return {"compileError": text, "error": "compilation failed:\n" + text}
    if "runs" not in raw:
        return raw
    return {"results": judge(lang, raw["runs"], nonce, good) + bad}


def _crash_reason(lang: str, run_: dict) -> str | None:
    rc = run_.get("rc")
    if run_.get("timeout"):
        return "time limit: the cases from here on took longer than %d s in total" % RUN_TIMEOUT
    if rc in (0, None):
        return None
    err = (run_.get("stderr") or "").strip()
    if lang == "go":
        err = re.sub(r"/tmp/fpcomp\w+/", "", err)
        # the headline, not the tail of a goroutine dump
        head = re.search(r"(?m)^(panic|fatal error):", err)
        if head:
            err = err[head.start():head.start() + 2500]
        if "goroutine stack exceeds" in err:
            return "runtime error: stack overflow (recursion too deep, or infinite)\n" + err[:1200]
        if "all goroutines are asleep - deadlock" in err:
            return ("deadlock: every goroutine is blocked (a channel, mutex or WaitGroup is "
                    "waited on that nothing will ever release)\n" + err[:1500])
        if "out of memory" in err:
            return "runtime error: out of memory (the %d MB limit)\n%s" % (runner.MEMORY_BYTES >> 20, err[:800])
    if rc < 0 or rc > 128:
        sig = -rc if rc < 0 else rc - 128
        what = {signal.SIGSEGV: "segmentation fault (often a stack overflow from very deep recursion)",
                signal.SIGABRT: "aborted",
                signal.SIGKILL: "killed (memory or CPU limit)",
                signal.SIGXCPU: "CPU limit of %d s exceeded" % runner.CPU_SECONDS}.get(sig)
        why = "runtime error: %s" % (what or runner._signal_name(sig))
    else:
        why = "runtime error: the program exited with code %d" % rc
    if err:
        why += "\n" + (err[:2500] if lang == "go" else err[-2000:])
    return why


def judge(lang: str, runs: list, nonce: str, good: list) -> list:
    found, loose, crash_at = {}, {}, {}
    for r in runs:
        got, rest = parse_cases(r["stdout"], nonce)
        off = r["offset"]
        for k, v in got.items():
            found[off + k] = v
        why = _crash_reason(lang, r)
        if why:
            idx = off + len(got)
            crash_at[idx] = why
            if rest:
                loose[idx] = rest
    results = []
    for n, case in enumerate(good):
        entry = {"id": case.get("id")}
        got_raw = found.get(n)
        if got_raw is None:
            entry.update(ok=False, error=crash_at.get(n) or
                         "not run: the time limit was used up by earlier cases")
            if n in loose:
                entry["stdout"] = loose[n][-runner.MAX_OUTPUT:]
            results.append(entry)
            continue
        entry["stdout"] = got_raw.get("stdout") or ""
        entry["ms"] = round(got_raw.get("ms") or 0, 2)
        if "error" in got_raw:
            entry.update(ok=False, error=got_raw["error"])
            results.append(entry)
            continue
        try:
            got = cpp.decode(got_raw.get("got"), case["outputType"])
            if case.get("validator"):
                args = {i["name"]: parsing.parse_value(i["rawValue"], i["type"])
                        for i in case["inputs"]}
                ok, got_s, why = parsing.validate_output(got, case["validator"], args,
                                                         case["outputType"])
                entry.update(ok=ok, got=got_s, validated=True)
                if case.get("expectedRaw"):
                    entry["expected"] = case["expectedRaw"] + "  (one valid answer)"
                if why:
                    entry["error"] = why
            elif case.get("expectedRaw"):
                ok, got_s, exp_s = parsing.compare_output(got, case["expectedRaw"],
                                                          case["outputType"])
                entry.update(ok=ok, got=got_s, expected=exp_s)
            else:
                entry.update(ok=None, got=parsing.format_value(got, case["outputType"]))
        except Exception as e:
            entry.update(ok=False, error="could not compare the result: %s" % e)
        results.append(entry)
    return results


# --------------------------------------------------------------------------
# diagnostics for the editor
# --------------------------------------------------------------------------
_GO_DIAG = re.compile(r"^(\w+)\.go:(\d+):(\d+): (.*)$")


def _server_findings(lang: str, code: str, box: list):
    """What the language server (gopls) finds beyond the compiler: Go's
    analyzers (nil dereferences, Printf args, unused writes...). Its fixes are
    offered by Ctrl+. (lsp.actions)."""
    try:
        srv = lsp.get(lang)
        found = lsp.diagnostics(srv, code, timeout=4) if srv else None
    except Exception:
        found = None
    for d in found or []:
        if lang == "go" and d.get("source") in ("compiler", "go list", "gopls", ""):
            continue                       # the compiler's own errors: `go build` says them
        if lang == "go" and d.get("source"):
            d["message"] = "[%s] %s" % (d["source"], d["message"])
        box.append(d)


def check(lang: str, code: str, detail: dict) -> dict:
    mod = module(lang)
    if len(code) > runner.MAX_CODE:
        return {"diagnostics": []}
    server_found: list = []
    worker = None
    if lang == "go":
        worker = threading.Thread(target=_server_findings, args=(lang, code, server_found), daemon=True)
        worker.start()
    raw = _child(lang, mod.files(code, detail, "check"), "check", compile_timeout=20, run_timeout=1)
    if worker:
        worker.join(6)
    if "diagnostics" not in raw:
        return {"diagnostics": list(server_found), "error": raw.get("error")}
    text = raw["diagnostics"]
    out, seen = [], set()
    fname = mod.signature(detail)[0]

    def add(ln, col, sev, msg):
        key = (ln, col, msg)
        if key not in seen:
            seen.add(key)
            out.append({"line": max(1, int(ln)), "col": max(1, int(col)),
                        "severity": sev, "message": msg})

    if lang == "go":
        import golang
        shift = golang.prepare(code)[1]
        last = max(1, code.count("\n") + 1)
        for line in text.splitlines():
            m = _GO_DIAG.match(line.strip())
            if not m:
                continue
            where, ln, col, msg = m.group(1), int(m.group(2)), int(m.group(3)), m.group(4)
            if where == "solution":
                if ln == 1:
                    col = max(1, col - shift)
                add(min(ln, last), col, "error", msg)
            elif where == "main":
                add(1, 1, "error", "the runner calls %s(...): %s" % (fname, msg))
            else:
                add(1, 1, "error", msg)
    return {"diagnostics": _merge(out, server_found)}


def _merge(out: list, extra: list) -> list:
    have = {(d["line"], d["message"].split("\n")[0]) for d in out}
    for d in extra:
        key = (d["line"], d["message"].split("\n")[0])
        if key not in have:
            have.add(key)
            out.append(d)
    out.sort(key=lambda d: (d["severity"] != "error", d["line"], d.get("col", 1)))
    return out[:60]


def script(lang: str, code: str) -> dict:
    mod = module(lang)
    if len(code) > runner.MAX_CODE:
        return {"error": "the editor holds more than %d characters" % runner.MAX_CODE}
    files, extra = mod.script_files(code)
    if files is None:
        return {"error": extra}
    raw = _child(lang, files, "script")
    if "compileError" in raw:
        raw["compileError"] = _clean_compile_error(lang, raw["compileError"], code)
        raw["error"] = "compilation failed:\n" + raw["compileError"]
    return raw


def fuzz(lang: str, code: str, reference: str, detail: dict, cases: list, budget: float = 5.0) -> dict:
    out_type = ((detail.get("examples") or [{}])[0] or {}).get("outputType") or "int"
    gen = runner.run_generate(reference, detail.get("functionName") or "solve", cases[0]["inputs"],
                              out_type, count=150, budget=budget, seed=int(time.time()) % 100000,
                              examples=[c["inputs"] for c in cases],
                              constraints=runner.constraints_text(detail))
    made = gen.get("cases") or []
    if not made:
        return {"error": gen.get("error") or "could not generate inputs for this problem"}
    batch = [{"id": n, "inputs": c["inputs"], "outputType": out_type,
              "expectedRaw": c["expectedRaw"]} for n, c in enumerate(made)]
    v = detail.get("algorithmOutputValidator")
    if v:
        for c in batch:
            c["validator"] = v
    res = run(lang, code, batch, detail)
    if res.get("compileError"):
        return {"error": res["error"]}
    checked = 0
    for c, r in zip(batch, res.get("results") or []):
        if r.get("ok") is False:
            vals = [i["rawValue"] for i in c["inputs"]]
            crash = bool(r.get("error")) and r.get("got") is None
            return {"checked": checked, "skipped": gen.get("rejected", 0), "failed": True,
                    "crash": crash, "input": "[" + ", ".join(vals) + "]",
                    "inputValues": vals, "got": (r.get("error") if crash else r.get("got")) or "",
                    "expected": c["expectedRaw"]}
        checked += 1
    return {"checked": checked, "skipped": gen.get("rejected", 0), "failed": False}
