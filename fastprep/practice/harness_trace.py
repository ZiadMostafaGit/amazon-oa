# Runs inside the sandbox: one test of the reader's code, recorded step by step.
# parsing.py has already been prepended, so parse_value / compare_output /
# ListNode / TreeNode are in scope, exactly as for a normal run.
#
# A step is "this line has just run, and this is what it changed": the line, the
# call it belongs to, the locals that are different now, any objects that are
# different now, how much had been printed, and the value returned or the error
# raised, if that is what the line did. Only differences are recorded; the page
# puts the states back together.
#
# When a limit is reached the recording is sent as it stands and the process
# ends there. Raising an exception to stop would be wrong: a bare "except:" in
# the reader's loop would swallow it and the loop would go on untraced.

def _main():
    import ast, base64, collections, dis, io, json, os, signal, sys, time, traceback, types
    from contextlib import redirect_stdout

    payload = json.loads(base64.b64decode(_PAYLOAD_B64))
    code, case, fname, caps = payload["code"], payload["case"], payload["function"], payload["caps"]
    cap_out, real_out = payload["maxOutput"], sys.stdout
    MAX_ITEMS, MAX_NODES, MAX_STR, MAX_OBJECTS = 64, 900, 300, 256

    out = io.StringIO()
    steps, hits, state = [], {}, {"bytes": 0, "events": 0, "on": False, "printed": 0}
    meta = {"function": fname}

    def finish(**extra):
        """Send what there is and end the process, whatever the reader's code is doing."""
        sys.settrace(None)
        body = dict(meta, lines=hits, stdout=out.getvalue()[:cap_out], stepCount=len(steps), **extra)
        text = json.dumps(body)[:-1] + ', "steps": [' + ",".join(steps) + "]}"
        real_out.write("\n#---RESULT:%s---\n" % _NONCE + text)
        real_out.flush()
        os._exit(0)

    def capped(kind, message):
        finish(capped={"kind": kind, "message": message})

    # ------------------------------------------------------------- values
    # Never repr() or iterate an object of the reader's own class: that would run
    # their code while it is being recorded. Built-in containers are read through
    # the built-in type's own methods for the same reason.
    PLAIN = (int, str, bool, float, type(None))
    SHOWN = {("fractions", "Fraction"), ("decimal", "Decimal"), ("datetime", "date"),
             ("datetime", "datetime"), ("datetime", "timedelta")}
    SKIP = (types.FunctionType, types.BuiltinFunctionType, types.MethodType, types.ModuleType, type)
    numbered, todo = {}, []                    # id(object) -> (number, object); the ref stops id reuse

    def number(v):
        if id(v) not in numbered:
            numbered[id(v)] = (len(numbered) + 1, v)
        return numbered[id(v)][0]

    def order(v):
        try:
            if all(type(x) in (int, str, float, bool) for x in v) or \
                    all(type(x) is tuple and all(type(y) in (int, str, float) for y in x) for x in v):
                return sorted(v)
        except TypeError:
            pass
        return list(v)

    def enc(v, left):
        """left: a one-element list, how many more values this variable may show"""
        t = type(v)
        left[0] -= 1
        if v is None or t is bool:
            return v
        if t is int:
            if -9007199254740992 < v < 9007199254740992:
                return v
            return {"k": "int", "v": str(v) if v.bit_length() < 400 else
                    "a whole number of %d bits" % v.bit_length()}
        if t is float:
            return {"k": "float", "v": repr(v)}
        if t is str:
            return v if len(v) <= MAX_STR else {"k": "str", "v": v[:MAX_STR], "n": len(v)}
        if isinstance(v, (list, tuple, set, frozenset, collections.deque)):
            base = (list if isinstance(v, list) else tuple if isinstance(v, tuple) else
                    collections.deque if isinstance(v, collections.deque) else
                    set if isinstance(v, set) else frozenset)
            n = base.__len__(v)
            items = []
            # a big set is not sorted at every step: the first few, as they come
            src = order(v) if base in (set, frozenset) and n <= 2000 else base.__iter__(v)
            for x in src:
                if len(items) >= MAX_ITEMS or left[0] <= 0:
                    break
                items.append(enc(x, left))
            if base is list and len(items) == n:
                return items
            kind = "set" if base is frozenset else base.__name__
            return {"k": kind, "v": items, "n": n}
        if isinstance(v, dict):
            rows = []
            for k, x in dict.items(v):
                if len(rows) >= MAX_ITEMS or left[0] <= 0:
                    break
                rows.append([enc(k, left), enc(x, left)])
            e = {"k": "dict", "v": rows, "n": dict.__len__(v)}
            if t is not dict:
                e["t"] = t.__name__
            return e
        if t is range:
            return {"k": "other", "v": repr(v)}
        if t in (bytes, bytearray):
            return {"k": "other", "v": repr(bytes(v[:60]))}
        if (t.__module__, t.__name__) in SHOWN:
            return {"k": "other", "v": str(v)}
        if t in (ListNode, TreeNode) or t.__module__ == "__solution__":
            if isinstance(v, BaseException):
                return {"k": "other", "v": t.__name__}
            todo.append(v)
            return {"@": number(v)}
        return {"k": "other", "v": t.__name__}

    def fields(v):
        """an object's own attributes, without running any property of its class"""
        d = {}
        try:
            d.update(object.__getattribute__(v, "__dict__"))
        except AttributeError:
            pass
        for c in type(v).__mro__:
            slots = c.__dict__.get("__slots__") or ()
            for s in (slots,) if isinstance(slots, str) else slots:
                m = c.__dict__.get(s)
                if isinstance(m, types.MemberDescriptorType):
                    try:
                        d[s] = m.__get__(v)
                    except AttributeError:
                        pass
        return {k: x for k, x in d.items() if isinstance(k, str) and not isinstance(x, SKIP)}

    sent = {}                                  # object number -> the JSON last sent for it

    def objects():
        """everything reachable from what was just encoded, if it is different"""
        delta, seen = {}, set()
        while todo and len(seen) < MAX_OBJECTS:
            v = todo.pop(0)
            n = number(v)
            if n in seen:
                continue
            seen.add(n)
            left = [MAX_NODES]
            js = json.dumps([type(v).__name__, {k: enc(x, left) for k, x in fields(v).items()}])
            if sent.get(n) != js:
                sent[n] = js
                delta[n] = js
        todo.clear()
        return delta

    def diff(a, b, path, found):
        """two lists of the same shape -> the few places that differ, or False"""
        if len(a) != len(b):
            return False
        for i in range(len(a)):
            x, y = a[i], b[i]
            if type(x) is list and type(y) is list:
                if not diff(x, y, path + [i], found):
                    return False
            elif type(x) is not type(y) or x != y or (type(x) is dict and json.dumps(x) != json.dumps(y)):
                found.append([path + [i], y])
                if len(found) > 6:
                    return False
        return True

    # -------------------------------------------------------------- frames
    class Call:
        __slots__ = ("n", "parent", "depth", "line", "raw", "val", "js", "raised")

    calls, live, stack = [0], {}, []
    outside = []                               # module-level containers the functions may change
    outside_js = {}

    def changes(call, frame):
        c, p, gone = {}, {}, []
        now = {}
        for k, v in frame.f_locals.items():
            if k.startswith("__") or k.startswith(".") or isinstance(v, SKIP):
                continue
            if k == "self" and type(v).__module__ == "__solution__" and type(v) not in (ListNode, TreeNode):
                for a, x in fields(v).items():        # an object's state reads better as self.count
                    now["self." + a] = x
            else:
                now[k] = v
        for k, v in now.items():
            # the same plain value as last time needs no second look; a container might
            # have been changed in place. Compare types too: True is 1 in Python.
            if type(v) in PLAIN and k in call.raw and type(call.raw[k]) is type(v) and call.raw[k] is v:
                continue
            e = enc(v, [MAX_NODES])
            js = json.dumps(e)
            if call.js.get(k) != js:
                was = call.val.get(k)
                found = []
                if type(was) is list and type(e) is list and len(js) > 40 and diff(was, e, [], found) and found:
                    p[k] = found
                else:
                    c[k] = js
                call.js[k], call.val[k] = js, e
            call.raw[k] = v
        for k in [k for k in call.js if k not in now]:
            gone.append(k)
            call.js.pop(k), call.val.pop(k, None), call.raw.pop(k, None)
        return c, p, gone

    def record(call, frame, line, **extra):
        c, p, gone = changes(call, frame)
        s = ['"l":%d,"f":%d,"d":%d' % (line, call.n, call.depth)]
        if c:
            s.append('"c":{%s}' % ",".join("%s:%s" % (json.dumps(k), js) for k, js in c.items()))
        if p:
            s.append('"p":' + json.dumps(p))
        if gone:
            s.append('"g":' + json.dumps(gone))
        glob = []
        for k, v in outside:
            js = json.dumps(enc(v, [MAX_NODES]))
            if outside_js.get(k) != js:
                outside_js[k] = js
                glob.append("%s:%s" % (json.dumps(k), js))
        if glob:
            s.append('"m":{%s}' % ",".join(glob))
        if "ret" in extra:
            s.append('"r":' + json.dumps(enc(extra.pop("ret"), [MAX_NODES])))
        h = objects()
        if h:
            s.append('"h":{%s}' % ",".join('"%d":%s' % (k, js) for k, js in h.items()))
        n = out.tell()
        if n != state["printed"]:
            state["printed"] = n
            s.append('"o":%d' % min(n, cap_out))
        for k, v in extra.items():
            s.append('"%s":%s' % (k, json.dumps(v)))
        text = "{" + ",".join(s) + "}"
        steps.append(text)
        state["bytes"] += len(text) + 1
        if len(steps) >= caps["steps"]:
            capped("steps", "The recording stops here, after %s steps. The run had not finished." %
                   format(len(steps), ","))
        if state["bytes"] > caps["bytes"]:
            capped("size", "The recording stops here: after %s steps it had reached the size limit. "
                   "The run had not finished. A smaller input replays in full." % format(len(steps), ","))
        if time.perf_counter() > state["until"]:
            slow()

    def slow():
        line = live and stack and stack[-1].line
        capped("time", "The recording stops here, after %g seconds%s. The run had not finished." %
               (caps["seconds"], " on line %d" % line if line else ""))

    def tracer(frame, event, arg):
        """called for every new frame; only the reader's named functions are followed"""
        co = frame.f_code
        if co.co_filename != "<solution>" or co.co_name.startswith("<"):
            return None
        call = live.get(frame)
        again = call is not None               # a generator carrying on after a yield
        if not again:
            call = Call()
            calls[0] += 1
            call.n, call.raw, call.val, call.js = calls[0], {}, {}, {}
            call.parent = stack[-1].n if stack else 0
            live[frame] = call
        call.depth = len(stack) + 1
        call.line, call.raised = None, False
        stack.append(call)
        if again:
            record(call, frame, frame.f_lineno, again=1)
        else:
            record(call, frame, co.co_firstlineno, n=co.co_name, u=call.parent)
        return follow

    def follow(frame, event, arg):
        call = live.get(frame)
        if call is None:
            return follow
        if event == "line":
            if call.line is not None:
                record(call, frame, call.line)
            call.line, call.raised = frame.f_lineno, False
            hits[call.line] = hits.get(call.line, 0) + 1
        elif event == "exception":
            kind, value = arg[0], arg[1]
            if kind in (StopIteration, GeneratorExit) or call.line is None:
                return follow                  # how a for loop ends, not an error
            name = kind.__name__
            # a message is only read from Python's own exceptions: str() of the
            # reader's class would run their code
            if kind.__module__ == "builtins" and value is not None:
                try:
                    text = BaseException.__str__(value)[:300]
                except Exception:
                    text = ""
                name += ": " + text if text else ""
            record(call, frame, call.line, x=name)
            call.line, call.raised = None, True
        elif event == "return":
            line = call.line or frame.f_lineno
            co = frame.f_code
            paused = co.co_flags & 0x20 and dis.opname[co.co_code[frame.f_lasti]] == "YIELD_VALUE"
            if call.raised:                    # leaving because of the error above
                record(call, frame, line, e=1)
            elif paused:
                record(call, frame, line, ret=arg, y=1)
            else:
                record(call, frame, line, ret=arg)
            if stack and stack[-1] is call:
                stack.pop()
            if not paused or call.raised:      # a generator carries on later
                live.pop(frame, None)
        return follow

    # --------------------------------------------- what the code says it is
    # Which names are positions in which list, which lists are used as a heap, a
    # stack or a queue: read from the source, never guessed from the names.
    def roles(tree):
        def name(n):
            if isinstance(n, ast.Name):
                return n.id
            if isinstance(n, ast.Attribute) and isinstance(n.value, ast.Name) and n.value.id == "self":
                return "self." + n.attr
            return None

        def index(n):
            if isinstance(n, ast.BinOp) and isinstance(n.op, (ast.Add, ast.Sub)) and \
                    isinstance(n.right, ast.Constant):
                return index(n.left)
            return name(n)

        at, cells, spans, kinds, pops, pushes = {}, {}, [], {}, set(), set()

        def point(a, i):
            if a and i and i != a and i not in at.setdefault(a, []):
                at[a].append(i)

        for n in ast.walk(tree):
            if isinstance(n, ast.Subscript):
                a, i = name(n.value), n.slice
                if a and isinstance(i, ast.Slice):
                    lo, hi = index(i.lower), index(i.upper)
                    point(a, lo), point(a, hi)
                    if lo and hi:
                        spans.append([lo, hi])
                elif a and isinstance(i, ast.Tuple) is False:
                    point(a, index(i))
                elif isinstance(n.value, ast.Subscript) and name(n.value.value):
                    g, r, c = name(n.value.value), index(n.value.slice), index(i)
                    if r and c and [r, c] not in cells.setdefault(g, []):
                        cells[g].append([r, c])
            elif isinstance(n, ast.Compare) and len(n.ops) == 1 and isinstance(n.ops[0], (ast.Lt, ast.LtE)):
                spans.append([name(n.left), name(n.comparators[0])])
            elif isinstance(n, ast.BinOp) and isinstance(n.op, ast.Sub):
                spans.append([name(n.right), name(n.left)])
            elif isinstance(n, ast.For) and isinstance(n.iter, ast.Call) and isinstance(n.iter.func, ast.Name):
                f, args = n.iter.func.id, n.iter.args
                if f == "enumerate" and args and isinstance(n.target, ast.Tuple) and len(args) == 1:
                    point(name(args[0]), name(n.target.elts[0]))
                if f == "range":
                    for x in args:
                        for y in ast.walk(x):
                            if isinstance(y, ast.Call) and isinstance(y.func, ast.Name) and y.func.id == "len" and y.args:
                                point(name(y.args[0]), name(n.target))
            elif isinstance(n, ast.Call):
                f = n.func
                called = f.attr if isinstance(f, ast.Attribute) else f.id if isinstance(f, ast.Name) else ""
                if called in ("heappush", "heappop", "heapify", "heapreplace", "heappushpop") and n.args:
                    if name(n.args[0]):
                        kinds[name(n.args[0])] = "heap"
                elif isinstance(f, ast.Attribute) and name(f.value):
                    who = name(f.value)
                    if called == "popleft" or (called == "pop" and n.args and
                                               isinstance(n.args[0], ast.Constant) and n.args[0].value == 0):
                        kinds.setdefault(who, "queue")
                    elif called == "pop" and not n.args:
                        pops.add(who)
                    elif called == "append":
                        pushes.add(who)
        for who in pops & pushes:
            kinds.setdefault(who, "stack")

        # "right - left + 1" counts the cells from left to right, so when one of the
        # two is a position in a list the other is as well. A size such as k, that is
        # never set again, is not one; but "left = right - k + 1" makes left one.
        moving = {name(t) for n in ast.walk(tree) for t in
                  (n.targets if isinstance(n, ast.Assign) else [n.target] if isinstance(n, (ast.AugAssign, ast.For)) else [])
                  for t in (t.elts if isinstance(t, ast.Tuple) else [t])}

        def window(n):
            if isinstance(n, ast.BinOp) and isinstance(n.op, ast.Add) and isinstance(n.right, ast.Constant) and \
                    n.right.value == 1 and isinstance(n.left, ast.BinOp) and isinstance(n.left.op, ast.Sub):
                return name(n.left.right), name(n.left.left)
            return None, None

        for n in ast.walk(tree):
            lo, hi = window(n)
            if lo in moving and hi in moving:
                for a in [a for a, v in at.items() if (lo in v) != (hi in v)]:
                    point(a, lo), point(a, hi)
            if isinstance(n, ast.Assign) and len(n.targets) == 1:
                (size, hi), to = window(n.value), name(n.targets[0])
                if to and size and hi and size not in moving:
                    for a in [a for a, v in at.items() if hi in v]:
                        point(a, to)
                        spans.append([to, hi])
        pairs = []
        for lo, hi in spans:
            if lo and hi and lo != hi and any(lo in v and hi in v for v in at.values()) and [lo, hi] not in pairs:
                pairs.append([lo, hi])
        returns = []
        for n in ast.walk(tree):
            if isinstance(n, ast.Return) and name(n.value) and name(n.value) not in returns:
                returns.append(name(n.value))

        # The lower end of a window normally moves forward only, so a step back is worth
        # pointing at. Not when the code means it: "left -= 1", a for loop starting over,
        # or a value set again for each round of an outer loop.
        def assigned(n):
            if isinstance(n, ast.Assign):
                return {name(x) for t in n.targets for x in (t.elts if isinstance(t, ast.Tuple) else [t])}
            return {name(n.target)} if isinstance(n, ast.AugAssign) else set()

        def inside(loop):
            """names set in this loop itself, and names set in the loops within it"""
            own, inner, todo = set(), set(), list(loop.body)
            while todo:
                n = todo.pop()
                if isinstance(n, (ast.For, ast.While)):
                    for m in ast.walk(n):
                        inner |= assigned(m)
                else:
                    own |= assigned(n)
                    todo.extend(ast.iter_child_nodes(n))
            return own, inner

        meant = set()
        for n in ast.walk(tree):
            if isinstance(n, ast.AugAssign) and isinstance(n.op, ast.Sub):
                meant.add(name(n.target))
            if isinstance(n, ast.For):
                meant |= {name(x) for x in ast.walk(n.target)}
            if isinstance(n, (ast.For, ast.While)):
                own, inner = inside(n)
                meant |= own & inner
        forward = [lo for lo in dict.fromkeys(p[0] for p in pairs) if lo not in meant]
        return {"at": at, "cells": cells, "spans": pairs, "kinds": kinds, "returns": returns, "forward": forward}

    # ---------------------------------------------------------------- run
    ns = {"ListNode": ListNode, "TreeNode": TreeNode, "__name__": "__solution__"}
    buf = io.StringIO()
    try:
        tree = ast.parse(code, "<solution>")
        meta["roles"] = roles(tree)
        with redirect_stdout(buf):
            exec(compile(tree, "<solution>", "exec"), ns)
    except BaseException as e:
        line = getattr(e, "lineno", None) if isinstance(e, SyntaxError) else None
        for f, n in traceback.walk_tb(e.__traceback__):
            if f.f_code.co_filename == "<solution>":
                line = n
        finish(error="your code raised while loading:\n" + traceback.format_exc(limit=6), errorLine=line)

    fn = ns.get(fname)
    if not callable(fn):
        finish(error="no function named %s(...) is defined." % fname)
    try:
        args = [parse_value(i["rawValue"], i["type"]) for i in case["inputs"]]
    except Exception as e:
        finish(error="could not parse this test's input: %s" % e)

    for k, v in ns.items():
        if not k.startswith("__") and isinstance(v, (list, dict, set, collections.deque)):
            outside.append((k, v))
    outside = outside[:12]

    state["until"] = time.perf_counter() + caps["seconds"]
    # a long comprehension or a built-in fed by one never reaches the tracer
    signal.signal(signal.SIGALRM, lambda *_: slow())
    signal.setitimer(signal.ITIMER_REAL, caps["seconds"] + 0.5)
    failed = None
    with redirect_stdout(out):
        sys.settrace(tracer)
        try:
            got = fn(*args)
        except BaseException as e:
            sys.settrace(None)
            failed = e
        finally:
            sys.settrace(None)
    signal.setitimer(signal.ITIMER_REAL, 0)

    if failed is not None:
        line = None
        for f, n in traceback.walk_tb(failed.__traceback__):
            if f.f_code.co_filename == "<solution>":
                line = n
        text = "".join(traceback.format_exception(type(failed), failed, failed.__traceback__.tb_next, limit=6))
        finish(result={"ok": False, "error": text}, errorLine=line)

    result = {}
    try:
        if case.get("validator"):
            named = {i["name"]: a for i, a in zip(case["inputs"], args)}
            ok, got_s, why = validate_output(got, case["validator"], named, case["outputType"])
            result = {"ok": ok, "got": got_s}
            if why:
                result["error"] = why
        elif case.get("expectedRaw"):
            ok, got_s, exp_s = compare_output(got, case["expectedRaw"], case["outputType"])
            result = {"ok": ok, "got": got_s, "expected": exp_s}
        else:
            result = {"ok": None, "got": format_value(got, case["outputType"])}
    except Exception as e:
        result = {"ok": False, "error": "could not compare the result: %s" % e}
    for k in ("got", "expected"):
        if len(result.get(k) or "") > 20000:
            result[k] = result[k][:20000] + "..."
    finish(result=result)


_main()
