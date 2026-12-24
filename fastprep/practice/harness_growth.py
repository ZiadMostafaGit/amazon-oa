# Runs inside the sandbox: how long the reader's function takes as its input grows.
# parsing.py has been prepended. Each size is run a few times and the fastest
# kept, because the slower ones were interrupted by something else. It stops
# before a size that would not fit in the time left, and says nothing it did
# not measure.

def _main():
    import base64, io, json, os, signal, sys, time
    from contextlib import redirect_stdout

    payload = json.loads(base64.b64decode(_PAYLOAD_B64))
    fname, budget, real_out = payload["function"], payload["budget"], sys.stdout
    points = []

    def finish(**extra):
        real_out.write("\n#---RESULT:%s---\n" % _NONCE + json.dumps(dict(extra, points=points)))
        real_out.flush()
        os._exit(0)

    def load(code):
        ns = {"ListNode": ListNode, "TreeNode": TreeNode, "__name__": "__solution__"}
        with redirect_stdout(io.StringIO()):
            exec(compile(code, "<solution>", "exec"), ns)
        return ns[fname]

    def run(fn, inputs):
        args = [parse_value(i["rawValue"], i["type"]) for i in inputs]
        with redirect_stdout(io.StringIO()):
            t = time.perf_counter()
            got = fn(*args)
            return (time.perf_counter() - t) * 1000, got

    signal.signal(signal.SIGALRM, lambda *_: finish())
    signal.setitimer(signal.ITIMER_REAL, budget)
    until = time.perf_counter() + budget - 0.3
    try:
        fn, ref = load(payload["code"]), load(payload["reference"])
        out_t = payload["outputType"]
        for s in payload["sizes"][:2]:
            # an input the reference rejects, or answers differently, says nothing about speed
            if not values_equal(to_jsonable(run(fn, s["inputs"])[1], out_t),
                                to_jsonable(run(ref, s["inputs"])[1], out_t), out_t):
                finish(why="the answers differ from the reference on a scaled input")
        for s in payload["sizes"]:
            if points and time.perf_counter() + points[-1]["ms"] / 1000 * 4.5 > until:
                break
            best = None
            for _ in range(3):
                ms = run(fn, s["inputs"])[0]
                best = ms if best is None else min(best, ms)
                if best > 250:
                    break
            points.append({"n": s["n"], "ms": round(best, 4)})
    except BaseException as e:
        finish(why="%s on a scaled input" % type(e).__name__)
    finish()


_main()
