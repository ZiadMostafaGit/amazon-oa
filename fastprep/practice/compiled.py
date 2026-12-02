"""Java, Rust and Go: compile in the sandbox, run every case in one process,
judge in Python with the same comparison code as Python and C++.

    run(lang, code, cases, detail)    the judged run (Run tests / Submit)
    check(lang, code, detail)         compiler diagnostics for the editor
    script(lang, code)                Run code: your own main()
    fuzz(lang, code, ref, detail, cases)   random tests against the reference

The per-language bits (files, compiler flags, memory) are in LANGS; the
language modules (java.py, rust.py, golang.py) know the types and build the sources.
"""

from __future__ import annotations

import json
import os
import re
import secrets
import shutil
import signal
import time

import cpp
import parsing
import runner


def _which(*names):
    for n in names:
        p = shutil.which(n)
        if p:
            return os.path.realpath(p)
    return None


JAVAC = _which("javac")
JAVA = os.path.join(os.path.dirname(JAVAC), "java") if JAVAC else _which("java")
RUSTC = _which("rustc")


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
    tools = [os.path.join(tooldir, t) for t in ("compile", "link")]
    ok = bool(goroot) and all(os.path.exists(t) for t in tools) and os.path.exists(cfg)
    return goroot, tools[0], tools[1], cfg, ok


GOROOT, GO_COMPILE, GO_LINK, GO_IMPORTCFG, HAS_GO = _go_tools()

COMPILE_TIMEOUT = 30
RUN_TIMEOUT = 8

# The JVM reserves address space far beyond what it uses (heap, metaspace,
# code cache, a 512 MB stack for your recursion), so it gets a roomy RLIMIT_AS
# and its real memory is bounded by -Xmx instead. rustc (LLVM) also needs more
# than 768 MB of address space to compile; the compiled program is put back
# under the usual limit before it runs.
JVM_FLAGS = ["-XX:+UseSerialGC", "-XX:CompressedClassSpaceSize=64m",
             "-XX:ReservedCodeCacheSize=64m", "-XX:MaxMetaspaceSize=192m", "-Xshare:auto",
             "-XX:-UsePerfData"]


def _preamble(mem_bytes: int) -> str:
    p = runner.LIMIT_PREAMBLE.replace("(getattr(_r, 'RLIMIT_NPROC', None), 256)", "(None, 0)")
    p = p.replace("(_r.RLIMIT_AS, %d)" % runner.MEMORY_BYTES, "(_r.RLIMIT_AS, %d)" % mem_bytes)
    assert p != runner.LIMIT_PREAMBLE
    return p


def _java_cfg():
    javac = [JAVAC or "javac", "-J-Xmx384m"] + ["-J" + f for f in JVM_FLAGS] + \
            ["-J-XX:TieredStopAtLevel=1", "-encoding", "UTF-8", "-nowarn", "-proc:none", "-g"]
    return {
        "label": "Java", "runnable": bool(JAVAC and JAVA and os.path.exists(JAVA)),
        "compile": lambda names: [javac + ["-d", "."] + names],
        "check": lambda names: javac + ["-Xlint:none", "-d", "chk"] + names,
        "run": lambda main="Main": [JAVA or "java", "-Xmx512m"] + JVM_FLAGS + ["-cp", ".", main],
        "mem": 3 << 30, "nproc": 256, "stackMB": None,
        "env": {"PATH": ":".join(dict.fromkeys([os.path.dirname(JAVAC or "/usr/bin/javac"),
                                                "/usr/bin", "/bin"]))},
    }


def _rust_cfg():
    base = [RUSTC or "rustc", "--edition", "2021"]
    return {
        "label": "Rust", "runnable": bool(RUSTC),
        "compile": lambda names: [base + ["-O", "-C", "debuginfo=0", "-A", "warnings",
                                          "--crate-name", "main", "-o", "main", "main.rs"]],
        "check": lambda names: base + ["--error-format=json", "--emit=metadata", "-A", "unused",
                                       "-A", "dead_code", "--crate-name", "main",
                                       "-o", "chk.rmeta", "main.rs"],
        "run": lambda main=None: ["./main"],
        "mem": 2 << 30, "nproc": 256, "stackMB": 256, "runMemMB": runner.MEMORY_BYTES >> 20,
        "env": {"PATH": ":".join(dict.fromkeys([os.path.dirname(RUSTC or "/usr/bin/rustc"),
                                                "/usr/bin", "/bin"]))},
    }


def _go_cfg():
    base = [GO_COMPILE, "-p", "main", "-importcfg", GO_IMPORTCFG, "-pack", "-complete"]
    return {
        "label": "Go", "runnable": HAS_GO,
        "compile": lambda names: [base + ["-o", "main.a"] + names,
                                  [GO_LINK, "-s", "-w", "-importcfg", GO_IMPORTCFG, "-o", "main", "main.a"]],
        "check": lambda names: base + ["-e", "-o", "chk.a"] + names,
        "run": lambda main=None: ["./main"],
        # goroutines run on OS threads, which count against RLIMIT_NPROC
        "mem": 2 << 30, "nproc": 256, "stackMB": None, "runMemMB": runner.MEMORY_BYTES >> 20,
        "env": {"PATH": "/usr/bin:/bin", "GOROOT": GOROOT, "GOMAXPROCS": "4"},
    }


LANGS = {"java": _java_cfg(), "rust": _rust_cfg(), "go": _go_cfg()}


def module(lang: str):
    if lang == "java":
        import java
        return java
    if lang == "go":
        import golang
        return golang
    import rust
    return rust


def runnable(lang: str) -> bool:
    return LANGS[lang]["runnable"]


def _child(lang: str, files: dict, mode: str, cases=None, tag="", main=None,
           compile_timeout=COMPILE_TIMEOUT, run_timeout=RUN_TIMEOUT) -> dict:
    cfg = LANGS[lang]
    names = (sorted(n for n in files if n.endswith(".java")) if lang == "java" else
             sorted(n for n in files if n.endswith(".go")) if lang == "go" else ["main.rs"])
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
# output parsing: result lines, and (Rust) per-case output between markers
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
    call = {"java": "new Solution().%s(...)", "go": "%s(...)"}.get(lang, "Solution::%s(...)") % fname
    return ("The runner calls %s with these arguments:\n    %s\n"
            "Keep that name and those parameter types.\n\n" % (call, head[0] if head else fname))


def _clean_compile_error(lang: str, text: str, code: str = "") -> str:
    """Java: take the standard imports back off line 1 of what javac echoes.
    Go: line-1 columns as you see them (the runner's package line is there)."""
    if lang == "go":
        import golang
        return golang.clean_errors(text, code)
    if lang != "java":
        return text
    import java
    pre, out, cut = java.IMPORTS, [], False
    for line in text.split("\n"):
        if line.startswith(pre):
            out.append(line[len(pre):])
            cut = True
            continue
        if cut and re.fullmatch(r"\s*\^\s*", line) and line.startswith(" " * len(pre)):
            line = line[len(pre):]
        cut = False
        out.append(line)
    return "\n".join(out)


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
        harness_file = {"java": "Main.java", "go": "main.go"}.get(lang, "main.rs")
        if harness_file in text:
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
    if lang == "rust" and "has overflowed its stack" in err:
        why = "runtime error: stack overflow (recursion too deep, or infinite)"
    elif rc < 0 or rc > 128:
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
_JAVA_DIAG = re.compile(r"^(\w+)\.java:(\d+): (error|warning): (.*)$")
_GO_DIAG = re.compile(r"^(\w+)\.go:(\d+):(\d+): (.*)$")


def check(lang: str, code: str, detail: dict) -> dict:
    mod = module(lang)
    if len(code) > runner.MAX_CODE:
        return {"diagnostics": []}
    raw = _child(lang, mod.files(code, detail, "check"), "check", compile_timeout=20, run_timeout=1)
    if "diagnostics" not in raw:
        return {"diagnostics": [], "error": raw.get("error")}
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
        return {"diagnostics": out[:60]}
    if lang == "java":
        import java
        lines = text.split("\n")
        for k, line in enumerate(lines):
            m = _JAVA_DIAG.match(line)
            if not m:
                continue
            where, ln, sev, msg = m.groups()
            col = 1
            for j in (k + 2, k + 3):
                if j < len(lines) and re.fullmatch(r"\s*\^\s*", lines[j] or "x"):
                    col = lines[j].index("^") + 1
                    break
            # extra lines like "symbol: method foo(int)" make the message useful
            extra = [l.strip() for l in lines[k + 3:k + 6] if re.match(r"\s+(symbol|location|required|found|reason):", l)]
            if extra:
                msg += " (" + "; ".join(extra) + ")"
            if where == "Solution":
                if int(ln) == 1:
                    col = max(1, col - len(java.IMPORTS))
                add(ln, col, "warning" if sev == "warning" else "error", msg)
            elif where == "Main":
                add(1, 1, "error", "the runner calls new Solution().%s(...): %s" % (fname, msg))
    else:
        for line in text.splitlines():
            try:
                d = json.loads(line)
            except ValueError:
                continue
            if d.get("$message_type", "diagnostic") != "diagnostic":
                continue
            level = d.get("level")
            if level not in ("error", "warning"):
                continue
            spans = d.get("spans") or []
            prim = next((s for s in spans if s.get("is_primary")), spans[0] if spans else None)
            if not prim:
                continue
            msg = d.get("message") or ""
            if prim.get("label"):
                msg += ": " + prim["label"]
            helps = [c.get("message") for c in d.get("children") or []
                     if c.get("level") == "help" and c.get("message")]
            if helps:
                msg += " (help: " + helps[0] + ")"
            if prim.get("file_name", "").endswith("solution.rs"):
                add(prim["line_start"], prim["column_start"], level, msg)
            elif level == "error":
                add(1, 1, "error", "the runner calls Solution::%s(...): %s" % (fname, msg))
    return {"diagnostics": out[:60]}


def script(lang: str, code: str) -> dict:
    mod = module(lang)
    if len(code) > runner.MAX_CODE:
        return {"error": "the editor holds more than %d characters" % runner.MAX_CODE}
    files, extra = mod.script_files(code)
    if files is None:
        return {"error": extra}
    raw = _child(lang, files, "script", main=extra if lang == "java" else None)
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
