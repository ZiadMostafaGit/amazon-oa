"""Run untrusted user code against a problem's visible examples.

Threat model: the code in the editor is hostile. It never runs in the server
process, never touches the problem database, and never reaches the network.

Isolation, strongest available first:
  1. bubblewrap (`bwrap`): a new user/pid/net/ipc/uts namespace, no network
     interface at all, the filesystem reduced to a read-only /usr (+ /lib,
     /etc/ssl for nothing in particular) and a private tmpfs. The payload is
     fed on stdin, so the child sees no path into the host.
  2. bubblewrap sharing the host's network: everything above except the
     network namespace. Some machines - a container without CAP_NET_ADMIN, a
     hardened kernel, a locked-down systemd unit - let bwrap make every other
     namespace but refuse to let the sandbox bring up its own loopback:
         bwrap: loopback: Failed RTM_NEWADDR: Operation not permitted
     There, a full sandbox is not a stricter option, it is a broken one: every
     run dies before your code starts. So we keep the rest and say plainly
     that the network is not sealed off.
  3. plain subprocess: same resource limits and timeout, but only the OS user
     separates it from your files. The app says so in the UI and the README;
     it is a fallback for machines without bwrap, not an equivalent.

Which of the three is in force is decided by RUNNING bwrap once and looking,
not by `which bwrap`: whether the binary exists says nothing about whether
this kernel, container or unit will let it do its job.

In both cases the child gets RLIMIT_CPU, RLIMIT_AS, RLIMIT_NOFILE,
RLIMIT_NPROC and RLIMIT_FSIZE, a wall-clock timeout enforced by the parent,
and its output is capped. The child is killed by process group on timeout.
"""

from __future__ import annotations

import base64
import json
import os
import re
import resource
import secrets
import shutil
import signal
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))

# --- limits ---------------------------------------------------------------
WALL_TIMEOUT = 10          # seconds, parent-enforced
CPU_SECONDS = 8            # RLIMIT_CPU, child-enforced
MEMORY_BYTES = 768 << 20   # RLIMIT_AS
MAX_OUTPUT = 64_000        # bytes of stdout kept per run
MAX_CODE = 200_000         # characters of user code accepted

BWRAP = shutil.which("bwrap")

# Namespace flags, strongest first. `--share-net` is bwrap's own escape hatch
# for "--unshare-all, but not the network", which is exactly the machine that
# cannot set up a loopback inside a fresh net namespace.
_TIERS = [("bubblewrap", []), ("bubblewrap-shared-net", ["--share-net"])]
_SANDBOX = None          # ("bubblewrap" | "bubblewrap-shared-net" | "subprocess", [flags])


def _works(flags: list) -> bool:
    """Can bwrap actually start a sandbox here, with these flags?"""
    python = sys.executable or "python3"
    argv = _bwrap_argv(python, flags)[:-1] + ["-c", "pass"]
    try:
        p = subprocess.run(argv, stdin=subprocess.DEVNULL, capture_output=True, timeout=20)
    except (OSError, subprocess.SubprocessError):
        return False
    return p.returncode == 0


def _sandbox() -> tuple:
    """The best tier that works on this machine, worked out once and kept."""
    global _SANDBOX
    if _SANDBOX is None:
        _SANDBOX = ("subprocess", [])
        if BWRAP:
            for kind, flags in _TIERS:
                if _works(flags):
                    _SANDBOX = (kind, flags)
                    break
    return _SANDBOX


def demote_sandbox() -> str:
    """Forget what we decided and work it out again.

    A sandbox can stop working while the app is up - a container is reconfigured,
    a namespace limit is reached - and the first run to hit it should not be the
    only one that ever tells you.
    """
    global _SANDBOX
    _SANDBOX = None
    return sandbox_kind()


def sandbox_kind() -> str:
    kind = _sandbox()[0]
    BWRAP_ACTIVE[0] = kind.startswith("bubblewrap")
    if kind == "subprocess" and _drop_to_nobody():
        return "unprivileged-user" + ("-no-net" if os.path.exists(NETBLOCK_FLAG) else "")
    return kind


def sandbox_note() -> str:
    """One sentence for the banner, the badge and the README."""
    kind = sandbox_kind()
    if kind == "bubblewrap":
        return ("bubblewrap: new user/pid/net/ipc namespaces, no network interface, "
                "read-only /usr, private tmpfs")
    if kind == "bubblewrap-shared-net":
        return ("bubblewrap, but this machine will not let the sandbox create its own "
                "network namespace, so your code SHARES this host's network. Everything "
                "else - filesystem, pids, ipc - is still isolated")
    if kind.startswith("unprivileged-user"):
        return ("runs as the unprivileged user nobody: it cannot write the app or read your "
                "progress, " + ("and a firewall rule blocks all of its network traffic"
                                if kind.endswith("no-net") else "but it can reach the network")
                + "; resource limits and a timeout apply")
    return ("no bubblewrap here, so only resource limits and a timeout separate your "
            "code from your files")


# The limits are applied by the child itself, not by preexec_fn on the parent
# side: bwrap has to clone new namespaces before it execs anything, and an
# RLIMIT_NPROC inherited from the parent makes that clone fail with EAGAIN.
# Soft and hard are set to the same value, so the user's code cannot raise them
# back (an unprivileged process may only lower a hard limit).
LIMIT_PREAMBLE = """import resource as _r, sys as _s
for _lim, _val in ((_r.RLIMIT_CPU, %(cpu)d), (_r.RLIMIT_AS, %(mem)d),
                   (_r.RLIMIT_NOFILE, 256), (_r.RLIMIT_FSIZE, %(fsize)d),
                   (_r.RLIMIT_CORE, 0), (getattr(_r, 'RLIMIT_NPROC', None), 256)):
    if _lim is None:
        continue
    try:
        _r.setrlimit(_lim, (_val, _val))
    except (ValueError, OSError):
        pass
_s.setrecursionlimit(20000)
del _r, _lim, _val
""" % {"cpu": CPU_SECONDS, "mem": MEMORY_BYTES, "fsize": 16 << 20}


# Where namespaces are refused (a container on a kernel that restricts them),
# the next best wall is a different user. A server running as root hands the
# child to `nobody`: it cannot write the app, read progress.db (kept 0600 in a
# 0700 directory) or signal the server, and the image's firewall rule rejects
# every packet that user sends (see docker/entrypoint.sh).
SANDBOX_UID = int(os.environ.get("FP_SANDBOX_UID", "65534"))
NETBLOCK_FLAG = "/run/fp-netblock"


def _drop_to_nobody() -> bool:
    return hasattr(os, "geteuid") and os.geteuid() == 0 and not BWRAP_ACTIVE[0]


BWRAP_ACTIVE = [False]


def _preexec(limit_here: bool):
    """Runs in the forked child, before exec."""
    drop = _drop_to_nobody()
    def fn():
        os.setsid()                  # own process group: the parent kills it whole
        if drop:
            os.setgroups([])
            os.setgid(SANDBOX_UID)
            os.setuid(SANDBOX_UID)
        if limit_here:               # only safe when we exec python directly
            resource.setrlimit(resource.RLIMIT_CPU, (CPU_SECONDS, CPU_SECONDS))
            resource.setrlimit(resource.RLIMIT_AS, (MEMORY_BYTES, MEMORY_BYTES))
            resource.setrlimit(resource.RLIMIT_NOFILE, (256, 256))
            resource.setrlimit(resource.RLIMIT_FSIZE, (16 << 20, 16 << 20))
            resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    return fn


# Read-only folders outside /usr a compiler needs, by the path the sandbox sees
# them at (compiled.py: Go's prepared standard library, when it was built on this
# machine rather than in the image). Never their own path: that would show whose
# home folder they are in.
EXTRA_RO: dict = {}


def _bwrap_argv(python: str, flags: list | None = None) -> list[str]:
    argv = [BWRAP,
            "--unshare-all",          # no network, pid, ipc, uts, cgroup, user
            ] + list(flags or []) + [
            "--die-with-parent",
            "--new-session",          # no terminal to inject into
            "--clearenv",
            "--setenv", "PATH", "/usr/bin",
            "--setenv", "HOME", "/tmp",
            "--setenv", "PYTHONDONTWRITEBYTECODE", "1",
            "--setenv", "PYTHONHASHSEED", "0",
            "--proc", "/proc",
            "--dev", "/dev",
            "--tmpfs", "/tmp",
            "--chdir", "/tmp"]
    for path in ("/usr", "/lib", "/lib64", "/bin", "/sbin", "/etc/alternatives"):
        if os.path.exists(path):
            argv += ["--ro-bind", path, path]
    for inside, path in EXTRA_RO.items():
        argv += ["--ro-bind", path, inside]
    return argv + [python, "-I", "-S", "-"]


_FUTURE_RE = re.compile(r"^from __future__ import .*$", re.M)


def _assemble(source: str, payload: dict, nonce: str, preamble: str | None = None) -> str:
    """Build the one program the sandbox runs.

    The payload (user code + cases) travels as a base64 literal inside the
    source rather than on stdin: `python -` reads stdin to EOF as the program
    itself, so nothing is left for the program to read. base64 also means no
    quoting or escaping question, whatever the user typed.

    `from __future__` imports must stay on the very first lines, so any that
    the embedded modules carry are hoisted.
    """
    futures = _FUTURE_RE.findall(source)
    body = _FUTURE_RE.sub("", source)
    blob = base64.b64encode(json.dumps(payload).encode("utf-8")).decode("ascii")
    return "".join([
        "\n".join(futures), "\n",
        LIMIT_PREAMBLE if preamble is None else preamble,
        "_PAYLOAD_B64 = '", blob, "'\n",
        "_NONCE = '", nonce, "'\n",
        body,
    ])


# bwrap prints its own failures on stderr and exits before the program it was
# asked to run ever starts. Those have nothing to do with the code in the
# editor, and must never be reported as if they did.
_BWRAP_FAILED = re.compile(r"^bwrap:", re.M)


def _run_child(source: str, payload: dict, _retry: bool = True, wall: int = 0,
               preamble: str | None = None) -> dict:
    """Execute `source` over `payload` inside the sandbox. Returns its JSON."""
    kind, flags = _sandbox()
    BWRAP_ACTIVE[0] = kind.startswith("bubblewrap")
    nonce = secrets.token_hex(8)
    python = sys.executable or "python3"
    argv = _bwrap_argv(python, flags) if kind.startswith("bubblewrap") \
        else [python, "-I", "-S", "-"]
    program = _assemble(source, payload, nonce, preamble)

    try:
        proc = subprocess.Popen(
            argv, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
            preexec_fn=_preexec(limit_here=not BWRAP), close_fds=True,
            cwd=tempfile.gettempdir(),
            env={"PATH": "/usr/bin", "HOME": "/tmp", "PYTHONDONTWRITEBYTECODE": "1"})
    except OSError as e:
        return {"error": "could not start the sandbox: %s" % e}

    try:
        out, err = proc.communicate(program.encode(), timeout=wall or WALL_TIMEOUT)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(proc.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            proc.kill()
        proc.communicate()
        return {"timeout": True,
                "error": "took longer than %d s and was killed" % (wall or WALL_TIMEOUT)}

    text = out.decode("utf-8", "replace")
    tag = "\n#---RESULT:%s---\n" % nonce
    marker = text.rfind(tag)
    if marker >= 0:
        try:
            return json.loads(text[marker + len(tag):])
        except json.JSONDecodeError as e:
            return {"error": "malformed result from the sandbox: %s" % e}

    # No verdict: the child died. Say why, in the user's terms.
    rc = proc.returncode or 0
    stderr_text = err.decode("utf-8", "replace")

    # The sandbox itself never started. Work out what this machine will allow
    # and run it again - once - so one bad tier does not break every run until
    # someone restarts the server.
    if _BWRAP_FAILED.search(stderr_text):
        if _retry:
            demote_sandbox()
            if sandbox_kind() != kind:
                return _run_child(source, payload, _retry=False, wall=wall, preamble=preamble)
        return {"sandboxError": True,
                "error": "Your code never ran: this machine would not let the "
                         "sandbox start.\n\n" + stderr_text.strip()[-2000:]}

    sig = -rc if rc < 0 else (rc - 128 if rc > 128 else 0)
    detail = stderr_text[-2000:].strip()
    if sig == signal.SIGXCPU:
        return {"timeout": True,
                "error": "your code used more than %d s of CPU and was stopped" % CPU_SECONDS}
    if sig == signal.SIGKILL:
        return {"timeout": True,
                "error": "your code was killed - it hit the %d s CPU limit, the %d MB memory "
                         "limit, or killed its own process" % (CPU_SECONDS, MEMORY_BYTES >> 20)}
    if sig:
        return {"error": "the sandbox stopped your code with signal %d%s"
                         % (sig, ("\n" + detail) if detail else "")}
    return {"error": detail or "your code exited without returning a result "
                               "(did it call sys.exit()?)"}


# --------------------------------------------------------------------------
# the harnesses that run inside the sandbox
# --------------------------------------------------------------------------
def _harness(kind: str) -> str:
    with open(os.path.join(HERE, "harness_%s.py" % kind), "r", encoding="utf-8") as f:
        return f.read()


def run_python(code: str, cases: list, function_name: str) -> dict:
    """cases: [{id, inputs:[{name,type,rawValue}], outputType, expectedRaw}]"""
    if len(code) > MAX_CODE:
        return {"error": "the editor holds more than %d characters" % MAX_CODE}
    parsing_src = open(os.path.join(HERE, "parsing.py"), "r", encoding="utf-8").read()
    payload = {"code": code, "cases": cases, "function": function_name,
               "maxOutput": MAX_OUTPUT}
    return _run_child(parsing_src + "\n\n" + _harness("python"), payload)


def run_diff(code: str, reference: str, function: str, inputs: list,
             out_type: str, trials: int = 300, budget: float = 6.0, seed: int = 1234,
             examples: list | None = None, constraints: str = "") -> dict:
    """Fuzz the user's code against a stored reference on generated inputs.

    Only useful where a verified reference exists, which is the whole point of
    the solution store: without one there is nothing to disagree with.
    """
    if len(code) > MAX_CODE:
        return {"error": "the editor holds more than %d characters" % MAX_CODE}
    with open(os.path.join(HERE, "parsing.py"), "r", encoding="utf-8") as f:
        parsing_src = f.read()
    with open(os.path.join(HERE, "gen.py"), "r", encoding="utf-8") as f:
        gen_src = f.read()
    # The sandbox runs ONE flat program, so gen.py's `import parsing` has no
    # module to find: drop it and unqualify the references it guards.
    gen_src = gen_src.replace("import parsing\n", "").replace("parsing.", "")
    src = [parsing_src, gen_src]
    # random inputs follow the rules the problem's own examples agree on
    glue = ("\nimport json as _gj\n"
            "_SEEDS = []\n"
            "for _ex in _gj.loads(%r):\n"
            "    try:\n"
            "        _SEEDS.append([parse_value(i['rawValue'], i['type']) for i in _ex])\n"
            "    except Exception:\n"
            "        pass\n"
            "try:\n"
            "    _PROF = learn(_SEEDS, %r, %r) if _SEEDS else None\n"
            "except Exception:\n"
            "    _PROF = None\n"
            "def gen_args(inputs, rng):\n"
            "    for _ in range(30):\n"
            "        r = rng.random()\n"
            "        if _PROF and r < 0.45:\n"
            "            raw = fresh(_PROF, inputs, rng)\n"
            "        elif _SEEDS and r < 0.9:\n"
            "            raw = perturb(variant_of(rng.choice(_SEEDS), rng), _PROF, rng) if _PROF else variant_of(rng.choice(_SEEDS), rng)\n"
            "        else:\n"
            "            raw = args_for(inputs, rng)\n"
            "        if not _PROF:\n"
            "            return raw\n"
            "        try:\n"
            "            raw = conform(raw, _PROF, rng)\n"
            "        except Exception:\n"
            "            raw = None\n"
            "        if raw is not None:\n"
            "            return raw\n"
            "    return args_for(inputs, rng)\n"
            % (json.dumps(examples or []), inputs, constraints or ""))
    payload = {"code": code, "reference": reference, "function": function,
               "inputs": inputs, "outputType": out_type, "trials": trials,
               "budget": budget, "seed": seed, "maxOutput": MAX_OUTPUT}
    return _run_child("\n\n".join(src) + glue + _harness("diff"), payload)


def run_generate(reference: str, function: str, inputs: list, out_type: str,
                 count: int = 6, budget: float = 6.0, seed: int = 99,
                 examples: list | None = None, constraints: str = "") -> dict:
    """Generate extra test cases by running a verified reference over random
    inputs. The expected values are that reference's behaviour - which is why
    only verified references are ever used, and why the app labels them."""
    with open(os.path.join(HERE, "parsing.py"), "r", encoding="utf-8") as f:
        parsing_src = f.read()
    with open(os.path.join(HERE, "gen.py"), "r", encoding="utf-8") as f:
        gen_src = f.read().replace("import parsing\n", "").replace("parsing.", "")
    payload = {"reference": reference, "function": function, "inputs": inputs,
               "outputType": out_type, "count": count, "budget": budget, "seed": seed,
               "examples": examples or [], "constraints": constraints or "",
               "maxOutput": MAX_OUTPUT}
    return _run_child(parsing_src + "\n\n" + gen_src + "\n\n" + _harness("gen"), payload)


def constraints_text(detail: dict) -> str:
    """The constraints in plain text, the repaired ones when a fix has them."""
    import fixes as _fx
    import fpdb as _fp
    fx = _fx.get(detail.get("id") or "") or {}
    raw = fx.get("constraints") or detail.get("constraints") or ""
    return _fp.html_to_text(raw) if "<" in raw else raw


def run_script(code: str) -> dict:
    """Run the editor's code as a program and report what it printed.

    The plain `python file.py` of this app: no cases, no function call, no
    expression to type - it exists so a `print` put in to check a loop can
    actually be read.
    """
    if len(code) > MAX_CODE:
        return {"error": "the editor holds more than %d characters" % MAX_CODE}
    parsing_src = open(os.path.join(HERE, "parsing.py"), "r", encoding="utf-8").read()
    payload = {"code": code, "maxOutput": MAX_OUTPUT}
    return _run_child(parsing_src + "\n\n" + _harness("script"), payload)


def run_snippet(code: str, snippet: str) -> dict:
    """Load the editor's code, then evaluate one expression or statement against
    it - the scratch pad. Same sandbox, same limits."""
    if len(code) + len(snippet) > MAX_CODE:
        return {"error": "the editor holds more than %d characters" % MAX_CODE}
    parsing_src = open(os.path.join(HERE, "parsing.py"), "r", encoding="utf-8").read()
    payload = {"code": code, "snippet": snippet, "maxOutput": MAX_OUTPUT}
    return _run_child(parsing_src + "\n\n" + _harness("snippet"), payload)


def run_sql(query: str, tabular: dict) -> dict:
    """Run one SQL statement per visible case against an in-memory SQLite db."""
    if len(query) > MAX_CODE:
        return {"error": "the editor holds more than %d characters" % MAX_CODE}
    payload = {"query": query, "tabular": tabular, "maxOutput": MAX_OUTPUT}
    return _run_child(_harness("sql"), payload)


# --------------------------------------------------------------------------
# C++
# --------------------------------------------------------------------------
CXX = shutil.which("g++")
# A precompiled <bits/stdc++.h> built into the image (see Dockerfile) turns a
# 2-3 s compile into well under one. Without it everything still works.
CPP_PCH = os.environ.get("FP_CPP_PCH", "/usr/local/share/fp-pch")
CPP_COMPILE_TIMEOUT = 20
CPP_RUN_TIMEOUT = 8


# The compiler has to fork (cc1plus, as, ld), so the driver cannot carry the
# process cap the Python runner does; the compiled program gets it instead,
# set to zero in harness_cpp.py just before it starts.
CPP_PREAMBLE = LIMIT_PREAMBLE.replace("(getattr(_r, 'RLIMIT_NPROC', None), 256)", "(None, 0)")
assert CPP_PREAMBLE != LIMIT_PREAMBLE


def _signal_name(sig: int) -> str:
    try:
        return signal.Signals(sig).name
    except ValueError:
        return "signal %d" % sig


def run_cpp(code: str, cases: list, detail: dict) -> dict:
    """Compile once, run every case in one process, judge each in Python."""
    import cpp
    import parsing
    if len(code) > MAX_CODE:
        return {"error": "the editor holds more than %d characters" % MAX_CODE}
    good, bad = [], []
    for c in cases:
        try:
            cpp.encode_case(c)
            good.append(c)
        except Exception as e:                      # a bad example, not the user's fault
            bad.append({"id": c.get("id"), "ok": False,
                        "error": "could not parse this example's input: %s" % e})
    nonce = secrets.token_hex(8)
    payload = {"source": cpp.program(code, detail, nonce),
               "cases": [cpp.encode_case(c) for c in good], "caseTag": "#---CASE:%s:" % nonce,
               "cxx": CXX or "g++", "maxOutput": MAX_OUTPUT,
               "pch": CPP_PCH if os.path.isdir(CPP_PCH) else None,
               "compileTimeout": CPP_COMPILE_TIMEOUT, "runTimeout": CPP_RUN_TIMEOUT}
    raw = _run_child(_harness("cpp"), payload,
                     wall=CPP_COMPILE_TIMEOUT + CPP_RUN_TIMEOUT + 5, preamble=CPP_PREAMBLE)
    if "compileError" in raw:
        text = raw["compileError"]
        fname, params, _ = cpp.signature(detail)
        if "harness.cpp" in text and ("was not declared" in text or "no matching function" in text
                                      or "has no member named" in text):
            want = cpp.starter(detail).split("{")[0].splitlines()[-1].strip()
            text = ("The runner calls %s(...) with these arguments:\n    %s\n"
                    "Define a function (or a Solution method) with that name that accepts them.\n\n"
                    % (fname, want)) + text
        return {"compileError": text, "error": "compilation failed:\n" + text}
    if "runs" not in raw:
        return raw                                   # the sandbox itself failed

    found, loose, crash_at = {}, {}, {}
    for run in raw["runs"]:
        got, rest = cpp.parse_cases(run["stdout"], nonce)
        off = run["offset"]
        for k, v in got.items():
            found[off + k] = v
        why = None
        rc = run.get("rc")
        if run.get("timeout"):
            why = "time limit: the cases from here on took longer than %d s in total" % CPP_RUN_TIMEOUT
        elif rc not in (0, None):
            if rc < 0:
                sig = -rc
                what = {signal.SIGSEGV: "segmentation fault (out-of-bounds index, null "
                                        "pointer, or stack overflow from very deep recursion)",
                        signal.SIGABRT: "aborted (a failed assert, or an exception escaped)",
                        signal.SIGFPE: "arithmetic error (division or modulo by zero)",
                        signal.SIGKILL: "killed (memory or CPU limit)",
                        signal.SIGXCPU: "CPU limit of %d s exceeded" % CPU_SECONDS}.get(sig)
                why = "runtime error: %s" % (what or _signal_name(sig))
            else:
                why = "runtime error: the program exited with code %d" % rc
            if run.get("stderr"):
                why += "\n" + run["stderr"].strip()[-2000:]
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
                entry["stdout"] = loose[n][-MAX_OUTPUT:]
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
    return {"results": results + bad}


_DIAG = re.compile(r"^(solution|harness)\.cpp:(\d+):(\d+): (fatal error|error|warning): (.*)$")


def check_cpp(code: str, detail: dict) -> dict:
    """Compile without linking and return what g++ says, line by line, for
    the editor to underline as you type."""
    import cpp
    if len(code) > MAX_CODE:
        return {"diagnostics": []}
    payload = {"source": cpp.program(code, detail, "check"), "cases": [], "caseTag": "",
               "cxx": CXX or "g++", "maxOutput": MAX_OUTPUT, "syntaxOnly": True,
               "pch": CPP_PCH if os.path.isdir(CPP_PCH) else None,
               "compileTimeout": 10, "runTimeout": 1}
    raw = _run_child(_harness("cpp"), payload, wall=15, preamble=CPP_PREAMBLE)
    if "diagnostics" not in raw:
        return {"diagnostics": [], "error": raw.get("error")}
    out, seen = [], set()
    fname, _, _ = cpp.signature(detail)
    for line in raw["diagnostics"].splitlines():
        m = _DIAG.match(line)
        if not m:
            continue
        where, ln, col, sev, msg = m.groups()
        if where == "harness":
            # the call the runner makes did not fit what you wrote
            ln, col = 1, 1
            msg = "the runner calls %s(...): %s. Expected: %s" % (
                fname, msg, cpp.starter(detail).split("{")[0].splitlines()[-1].strip())
        key = (ln, col, msg)
        if key in seen:
            continue
        seen.add(key)
        out.append({"line": int(ln), "col": int(col),
                    "severity": "warning" if sev == "warning" else "error", "message": msg})
    return {"diagnostics": out[:60]}


def run_cpp_script(code: str) -> dict:
    """Run code for C++: compile the editor as a whole program (your own
    main) and show what it printed. ListNode/TreeNode and std are in scope."""
    import cpp
    if len(code) > MAX_CODE:
        return {"error": "the editor holds more than %d characters" % MAX_CODE}
    if not re.search(r"\bmain\s*\(", code):
        return {"error": "Run code compiles your editor as a program, so it needs a main(). "
                         "Add one that calls your function and prints, e.g.\n\n"
                         "int main() {\n    vector<int> a = {1, 2, 3};\n    cout << solve(a) << endl;\n}"}
    payload = {"source": cpp.PRELUDE + '#line 1 "solution.cpp"\n' + code, "cases": [], "caseTag": "",
               "cxx": CXX or "g++", "maxOutput": MAX_OUTPUT, "script": True,
               "pch": CPP_PCH if os.path.isdir(CPP_PCH) else None,
               "compileTimeout": CPP_COMPILE_TIMEOUT, "runTimeout": CPP_RUN_TIMEOUT}
    raw = _run_child(_harness("cpp"), payload, wall=CPP_COMPILE_TIMEOUT + CPP_RUN_TIMEOUT + 5,
                     preamble=CPP_PREAMBLE)
    if "compileError" in raw:
        raw["error"] = "compilation failed:\n" + raw["compileError"]
    return raw


def fuzz_cpp(code: str, reference: str, detail: dict, cases: list, budget: float = 5.0) -> dict:
    """Random testing for C++: the verified Python reference makes inputs and
    answers, then your compiled code runs on all of them in one go."""
    import cpp
    out_type = ((detail.get("examples") or [{}])[0] or {}).get("outputType") or "int"
    gen = run_generate(reference, detail.get("functionName") or "solve", cases[0]["inputs"],
                       out_type, count=150, budget=budget, seed=int(time.time()) % 100000,
                       examples=[c["inputs"] for c in cases], constraints=constraints_text(detail))
    made = gen.get("cases") or []
    if not made:
        return {"error": gen.get("error") or "could not generate inputs for this problem"}
    batch = [{"id": n, "inputs": c["inputs"], "outputType": out_type,
              "expectedRaw": c["expectedRaw"]} for n, c in enumerate(made)]
    v = detail.get("algorithmOutputValidator")
    if v:
        for c in batch:
            c["validator"] = v
    res = run_cpp(code, batch, detail)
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


# --------------------------------------------------------------------------
# replay and growth (Python only)
# --------------------------------------------------------------------------
TRACE_CAPS = {"steps": 4000, "seconds": 4, "bytes": 2_500_000}


def run_trace(code: str, case: dict, function_name: str, caps: dict | None = None) -> dict:
    """One test, recorded step by step: same sandbox and limits as a normal run,
    plus caps on the recording itself (harness_trace.py)."""
    if len(code) > MAX_CODE:
        return {"error": "the editor holds more than %d characters" % MAX_CODE}
    with open(os.path.join(HERE, "parsing.py"), "r", encoding="utf-8") as f:
        parsing_src = f.read()
    payload = {"code": code, "case": case, "function": function_name,
               "maxOutput": 20_000, "caps": dict(TRACE_CAPS, **(caps or {}))}
    return _run_child(parsing_src + "\n\n" + _harness("trace"), payload)


def _count(v) -> int:
    """how many values an input holds: a string's characters, a grid's cells"""
    if isinstance(v, list):
        return sum(_count(x) for x in v) if v and isinstance(v[0], list) else len(v)
    return len(v) if isinstance(v, str) else 0


def run_growth(code: str, reference: str, detail: dict, cases: list, budget: float = 5.0) -> dict:
    """Time the reader's code on this problem's own example, scaled up by
    doubling (bigcases.scale_case). {"points": []} when that cannot be done
    honestly: small bounds, an input that does not scale, or a wrong answer."""
    import bigcases
    import parsing
    top = bigcases.target_size(detail)
    if not top or not cases or len(code) > MAX_CODE:
        return {"points": []}
    out_type = ((detail.get("examples") or [{}])[0] or {}).get("outputType") or "int"
    sizes = []
    for c in cases[:4]:
        n, sizes = 250, []
        while n <= min(64_000, max(top, 4000)):
            try:
                big = bigcases.scale_case(c["inputs"], n, seed=11)
            except Exception:
                big = None
            if not big:
                break
            held = max(_count(parsing.parse_value(i["rawValue"], i["type"])) for i in big)
            sizes.append({"n": held, "inputs": big})
            n *= 2
        if len(sizes) >= 4:
            break
    if len(sizes) < 4:
        return {"points": []}
    with open(os.path.join(HERE, "parsing.py"), "r", encoding="utf-8") as f:
        parsing_src = f.read()
    out = _run_child(parsing_src + "\n\n" + _harness("growth"),
                     {"code": code, "reference": reference, "outputType": out_type, "budget": budget,
                      "function": detail.get("functionName") or "solve", "sizes": sizes})
    # under a third of a millisecond the clock measures itself, not the code
    pts = [p for p in out.get("points") or [] if p["ms"] >= 0.3]
    if len(pts) < 4:
        return {"points": [], "why": out.get("why") or out.get("error") or "too fast or too few sizes to measure"}
    import math
    tail = pts[-4:]
    xs, ys = [math.log2(p["n"]) for p in tail], [math.log2(p["ms"]) for p in tail]
    mx, my = sum(xs) / 4, sum(ys) / 4
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / (sum((x - mx) ** 2 for x in xs) or 1)
    big = sizes[0]["inputs"]
    kinds = [parsing.parse_value(i["rawValue"], i["type"]) for i in big]
    largest = max(kinds, key=_count)
    unit = "characters" if isinstance(largest, str) else \
           "cells" if isinstance(largest, list) and largest and isinstance(largest[0], list) else "values"
    return {"points": pts, "perDoubling": round(2 ** slope, 2), "fitted": len(tail), "unit": unit}
