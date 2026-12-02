# Runs inside the sandbox: compile the C++ program the parent assembled, run
# it once over every case, and hand back what it printed. Judging happens in
# the parent, in Python, with the same comparison code the Python runner uses.
# parsing.py is NOT prepended here; nothing below needs it.

def _main():
    import base64, json, os, resource, shutil, subprocess, sys, tempfile

    payload = json.loads(base64.b64decode(_PAYLOAD_B64))
    cap = payload["maxOutput"]

    def emit(obj):
        sys.stdout.write("\n#---RESULT:%s---\n" % _NONCE + json.dumps(obj))
        sys.stdout.flush()

    work = tempfile.mkdtemp(prefix="fpcc")
    src, exe = os.path.join(work, "main.cpp"), os.path.join(work, "main")
    try:
        with open(src, "w", encoding="utf-8") as f:
            f.write(payload["source"])
        argv = [payload.get("cxx") or "g++", "-std=gnu++23", "-O2", "-pipe",
                "-fdiagnostics-color=never", "-w"]
        if payload.get("pch"):
            argv += ["-I", payload["pch"]]
        if payload.get("syntaxOnly"):
            argv = [a for a in argv if a not in ("-w", "-O2")] + ["-Wall", "-Wno-unused-function"]
            # a syntax check needs no optimisation, but the PCH was built at -O2
            argv += ["-O2", "-fsyntax-only", src]
        else:
            argv += [src, "-o", exe]
        try:
            cc = subprocess.run(argv, capture_output=True, timeout=payload["compileTimeout"],
                                cwd=work)
        except subprocess.TimeoutExpired:
            return emit({"compileError": "the compiler took longer than %d s"
                                         % payload["compileTimeout"]})
        if payload.get("syntaxOnly"):
            return emit({"diagnostics": cc.stderr.decode("utf-8", "replace")[-20000:],
                         "ok": cc.returncode == 0})
        if cc.returncode != 0:
            text = cc.stderr.decode("utf-8", "replace").replace(src, "main.cpp")
            return emit({"compileError": text[-12000:] or "the compiler failed (exit %d)"
                                                         % cc.returncode})

        def bigger_stack():
            # deep recursion is normal in tree and graph solutions
            soft, hard = resource.getrlimit(resource.RLIMIT_STACK)
            want = 256 << 20
            if hard != resource.RLIM_INFINITY:
                want = min(want, hard)
            try:
                resource.setrlimit(resource.RLIMIT_STACK, (want, hard))
            except (ValueError, OSError):
                pass
            # threads count as processes: concurrency problems start real
            # std::threads, so allow some (a fork bomb still stops here)
            try:
                resource.setrlimit(resource.RLIMIT_NPROC, (256, 256))
            except (ValueError, OSError, AttributeError):
                pass

        # One process runs every case. If it dies on case k, start again at
        # k+1, so one crash does not hide how the other cases went.
        import time
        if payload.get("script"):
            # Run code: your own main(), its output as is
            try:
                run = subprocess.run([exe], input=b"", capture_output=True,
                                     timeout=payload["runTimeout"], cwd=work, preexec_fn=bigger_stack)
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
                run = subprocess.run([exe], input=stdin.encode("utf-8"), capture_output=True,
                                     timeout=left, cwd=work, preexec_fn=bigger_stack)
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
