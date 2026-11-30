# Runs inside the sandbox for Java and Rust (C++ keeps harness_cpp.py):
# write the files, run the compile steps, then either report the compiler's
# diagnostics (check), run your own main (script), or run every case in one
# process, restarting after the case that crashed (judge). Judging happens in
# the parent, in Python, with the same comparison code as every language.

def _main():
    import base64, json, os, resource, shutil, subprocess, sys, tempfile, time

    payload = json.loads(base64.b64decode(_PAYLOAD_B64))
    cap = payload["maxOutput"]
    env = dict(payload.get("env") or {})
    env.setdefault("PATH", "/usr/bin:/bin")
    env.setdefault("HOME", "/tmp")

    def emit(obj):
        sys.stdout.write("\n#---RESULT:%s---\n" % _NONCE + json.dumps(obj))
        sys.stdout.flush()

    work = tempfile.mkdtemp(prefix="fpcomp")
    try:
        for name, text in payload["files"].items():
            with open(os.path.join(work, name), "w", encoding="utf-8") as f:
                f.write(text)
        mode = payload.get("mode", "judge")

        if mode == "check":
            try:
                cc = subprocess.run(payload["check"], capture_output=True, cwd=work, env=env,
                                    timeout=payload["compileTimeout"])
            except subprocess.TimeoutExpired:
                return emit({"diagnostics": "", "ok": False, "timeout": True})
            text = (cc.stderr + cc.stdout).decode("utf-8", "replace")
            return emit({"diagnostics": text[-40000:], "ok": cc.returncode == 0})

        for argv in payload.get("compile") or []:
            try:
                cc = subprocess.run(argv, capture_output=True, cwd=work, env=env,
                                    timeout=payload["compileTimeout"])
            except subprocess.TimeoutExpired:
                return emit({"compileError": "the compiler took longer than %d s"
                                             % payload["compileTimeout"]})
            if cc.returncode != 0:
                text = (cc.stderr + cc.stdout).decode("utf-8", "replace").replace(work + "/", "")
                return emit({"compileError": text[-12000:] or "the compiler failed (exit %d)"
                                                             % cc.returncode})

        nproc = payload.get("nproc")
        stack = payload.get("stackMB")

        def limits():
            if stack:
                soft, hard = resource.getrlimit(resource.RLIMIT_STACK)
                want = stack << 20
                if hard != resource.RLIM_INFINITY:
                    want = min(want, hard)
                try:
                    resource.setrlimit(resource.RLIMIT_STACK, (want, hard))
                except (ValueError, OSError):
                    pass
            if payload.get("runMemBytes"):
                m = payload["runMemBytes"]
                try:
                    resource.setrlimit(resource.RLIMIT_AS, (m, m))
                except (ValueError, OSError):
                    pass
            if nproc is not None:
                try:
                    resource.setrlimit(resource.RLIMIT_NPROC, (nproc, nproc))
                except (ValueError, OSError, AttributeError):
                    pass

        run_argv = payload["run"]
        if mode == "script":
            try:
                run = subprocess.run(run_argv, input=b"", capture_output=True, cwd=work, env=env,
                                     timeout=payload["runTimeout"], preexec_fn=limits)
                return emit({"printed": run.stdout.decode("utf-8", "replace")[:cap],
                             "stderr": run.stderr.decode("utf-8", "replace")[:cap],
                             "exit": run.returncode})
            except subprocess.TimeoutExpired as e:
                return emit({"printed": (e.stdout or b"").decode("utf-8", "replace")[:cap],
                             "stderr": "", "timeout": True,
                             "error": "stopped after %d s" % payload["runTimeout"]})

        cases, tag = payload["cases"], payload["caseTag"]
        runs, start, deadline = [], 0, time.time() + payload["runTimeout"]
        while start < len(cases):
            left = deadline - time.time()
            if left <= 0.05:
                break
            stdin = "%d %s\n" % (len(cases) - start, " ".join(cases[start:]))
            try:
                run = subprocess.run(run_argv, input=stdin.encode("utf-8"), capture_output=True,
                                     timeout=left, cwd=work, env=env, preexec_fn=limits)
                timed_out = False
            except subprocess.TimeoutExpired as e:
                run, timed_out = e, True
            out = (run.stdout or b"").decode("utf-8", "replace")[:4_000_000]
            err = (run.stderr or b"").decode("utf-8", "replace")[-cap:]
            done = out.count("\n" + tag)
            runs.append({"offset": start, "stdout": out, "stderr": err,
                         "rc": None if timed_out else run.returncode, "timeout": timed_out})
            if timed_out or run.returncode == 0:
                break
            start += done + 1
        emit({"runs": runs})
    finally:
        shutil.rmtree(work, ignore_errors=True)


_main()
