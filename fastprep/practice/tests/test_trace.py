"""Replay: one test of your Python, recorded step by step in the same sandbox."""
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import runner  # noqa: E402


def case(expected, output="int", **inputs):
    """inputs: name=(type, raw)"""
    return {"id": 1, "expectedRaw": expected, "outputType": output,
            "inputs": [{"name": k, "type": t, "rawValue": v} for k, (t, v) in inputs.items()]}


def trace(code, c, caps=None):
    return runner.run_trace(code, c, "solve", caps)


def last(out, name):
    """the last value recorded for a variable"""
    return [s["c"][name] for s in out["steps"] if name in s.get("c", {})][-1]


class TestSteps(unittest.TestCase):
    CODE = ("def solve(nums):\n"
            "    best = 0\n"
            "    for x in nums:\n"
            "        if x > best:\n"
            "            best = x\n"
            "    return best\n")

    def test_every_line_that_ran_is_a_step_with_what_it_changed(self):
        out = trace(self.CODE, case("5", nums=("int[]", "[2,5,3]")))
        self.assertEqual(out["result"], {"ok": True, "got": "5", "expected": "5"})
        self.assertEqual(out["steps"][0]["c"]["nums"], [2, 5, 3])
        changes = [(s["l"], s["c"]["best"]) for s in out["steps"] if "best" in s.get("c", {})]
        self.assertEqual(changes, [(2, 0), (5, 2), (5, 5)])
        self.assertEqual(out["steps"][-1]["r"], 5)
        self.assertEqual(out["lines"], {"2": 1, "3": 4, "4": 3, "5": 2, "6": 1})

    def test_a_wrong_answer_says_both(self):
        out = trace("def solve(nums):\n    return nums[0]\n", case("5", nums=("int[]", "[2,5,3]")))
        self.assertEqual(out["result"], {"ok": False, "got": "2", "expected": "5"})

    def test_a_list_changed_in_place_is_recorded_where_it_changed(self):
        """a long list sends only the places that changed; a short one is sent whole"""
        nums = list(range(20))
        out = trace("def solve(a):\n    a[0], a[2] = a[2], a[0]\n    return a\n",
                    case(str([2, 1, 0] + nums[3:]), "int[]", a=("int[]", str(nums))))
        self.assertTrue(out["result"]["ok"])
        self.assertEqual([s["p"]["a"] for s in out["steps"] if "p" in s], [[[[0], 2], [[2], 0]]])
        out = trace("def solve(a):\n    a[0], a[2] = a[2], a[0]\n    return a\n",
                    case("[3,2,1]", "int[]", a=("int[]", "[1,2,3]")))
        self.assertEqual(last(out, "a"), [3, 2, 1])

    def test_a_method_that_changes_its_argument(self):
        out = trace("def solve(a):\n    b = a\n    b.sort()\n    return a\n",
                    case("[1,2,3]", "int[]", a=("int[]", "[3,1,2]")))
        self.assertTrue(out["result"]["ok"], out["result"])
        self.assertEqual((last(out, "a"), last(out, "b")), ([1, 2, 3], [1, 2, 3]))

    def test_a_matrix_cell(self):
        grid = [[r * 5 + c for c in range(5)] for r in range(5)]
        out = trace("def solve(g):\n    for r in range(5):\n        for c in range(5):\n"
                    "            g[r][c] += 1\n    return g\n",
                    case(str([[v + 1 for v in row] for row in grid]), "int[][]", g=("int[][]", str(grid))))
        self.assertTrue(out["result"]["ok"])
        self.assertEqual(out["roles"]["cells"], {"g": [["r", "c"]]})
        self.assertIn([[[1, 0], 6]], [s["p"]["g"] for s in out["steps"] if "p" in s])

    def test_both_ends_of_a_window_point_into_the_string(self):
        """the left end is never used as an index here; "right - left + 1" says what it is"""
        out = trace("def solve(s):\n    last = {}\n    left = best = 0\n    for right, ch in enumerate(s):\n"
                    "        if ch in last:\n            left = last[ch] + 1\n        last[ch] = right\n"
                    "        best = max(best, right - left + 1)\n    return best\n", case("2", s=("String", '"abba"')))
        self.assertEqual(out["roles"]["at"]["s"], ["right", "left"])
        self.assertIn(["left", "right"], out["roles"]["spans"])
        out = trace("def solve(a, k):\n    out = 0\n    for right in range(len(a)):\n        left = right - k + 1\n"
                    "        out += left >= 0\n    return out\n", case("2", a=("int[]", "[1,2,3]"), k=("int", "2")))
        self.assertEqual(out["roles"]["at"]["a"], ["right", "left"], "k is a size, not a position")

    def test_which_pointers_should_only_move_forward(self):
        jump = trace("def solve(s):\n    last = {}\n    left = best = 0\n    for right, ch in enumerate(s):\n"
                     "        if ch in last:\n            left = last[ch] + 1\n        last[ch] = right\n"
                     "        best = max(best, right - left + 1)\n    return best\n", case("2", s=("String", '"abba"')))
        self.assertEqual(jump["roles"]["forward"], ["left"])
        self.assertEqual([s["c"]["left"] for s in jump["steps"] if "left" in s.get("c", {})], [0, 2, 1], "it went back")
        meant = trace("def solve(a):\n    out = 0\n    for i in range(len(a)):\n        lo, hi = i + 1, len(a) - 1\n"
                      "        while lo < hi:\n            out += a[lo] + a[hi]\n            lo += 1\n    return out\n",
                      case("7", a=("int[]", "[1,2,3,4]")))
        self.assertEqual(meant["roles"]["forward"], [], "lo starts again for each i")
        grow = trace("def solve(s):\n    lo, hi = 1, 1\n    while lo >= 0 and hi < len(s) and s[lo] == s[hi]:\n"
                     "        lo -= 1\n        hi += 1\n    return hi - lo - 1\n", case("3", s=("String", '"aba"')))
        self.assertEqual(grow["roles"]["forward"], [], "it is stepped back on purpose")

    def test_recursion_has_a_depth_and_a_caller(self):
        out = trace("def solve(n):\n    if n < 2:\n        return n\n"
                    "    return solve(n - 1) + solve(n - 2)\n", case("3", n=("int", "4")))
        calls = [s for s in out["steps"] if "n" in s]
        self.assertEqual(max(s["d"] for s in calls), 4)
        self.assertEqual(calls[0]["u"], 0)
        self.assertEqual([s["u"] for s in calls[1:4]], [1, 2, 3])
        self.assertEqual(sum("r" in s for s in out["steps"]), len(calls))

    def test_a_linked_list_is_objects_that_point_at_each_other(self):
        out = trace("def solve(head):\n    prev = None\n    while head:\n"
                    "        head.next, prev, head = prev, head, head.next\n    return prev\n",
                    case("[3,2,1]", "ListNode", head=("ListNode", "[1,2,3]")))
        self.assertTrue(out["result"]["ok"], out["result"])
        first = out["steps"][0]
        ref = str(first["c"]["head"]["@"])
        self.assertEqual(first["h"][ref][0], "ListNode")
        self.assertEqual(first["h"][ref][1]["val"], 1)
        turned = [s["h"][ref][1]["next"] for s in out["steps"][1:] if ref in s.get("h", {})]
        self.assertEqual(turned, [None])

    def test_a_tree(self):
        out = trace("def solve(root):\n    if not root:\n        return 0\n"
                    "    return 1 + max(solve(root.left), solve(root.right))\n",
                    case("3", root=("TreeNode", "[3,9,20,null,null,15,7]")))
        self.assertTrue(out["result"]["ok"], out["result"])
        kinds = {o[0] for s in out["steps"] for o in s.get("h", {}).values()}
        self.assertEqual(kinds, {"TreeNode"})

    def test_a_class_with_its_own_state(self):
        out = trace("class Store:\n    def __init__(self):\n        self.d = {}\n"
                    "    def put(self, k, v):\n        self.d[k] = v\n\n"
                    "def solve(ops):\n    s = Store()\n    for k, v in ops:\n        s.put(k, v)\n"
                    "    return len(s.d)\n",
                    case("2", ops=("int[][]", "[[1,2],[3,4]]")))
        self.assertTrue(out["result"]["ok"], out["result"])
        self.assertEqual(last(out, "self.d"), {"k": "dict", "v": [[1, 2], [3, 4]], "n": 2})

    def test_a_generator_yields_and_goes_on(self):
        out = trace("def solve(n):\n    def up():\n        for i in range(n):\n            yield i\n"
                    "    return sum(up())\n", case("3", n=("int", "3")))
        self.assertTrue(out["result"]["ok"], out["result"])
        self.assertEqual([s["r"] for s in out["steps"] if s.get("y")], [0, 1, 2])

    def test_what_was_printed_so_far(self):
        out = trace("def solve(n):\n    print('a')\n    print('bc')\n    return n\n", case("1", n=("int", "1")))
        self.assertEqual(out["stdout"], "a\nbc\n")
        self.assertEqual([s["o"] for s in out["steps"] if "o" in s], [2, 5])


class TestWhenItStops(unittest.TestCase):
    def test_an_exception_names_its_line(self):
        out = trace("def solve(nums):\n    i = 5\n    return nums[i]\n", case("1", nums=("int[]", "[1]")))
        self.assertFalse(out["result"]["ok"])
        self.assertIn("IndexError", out["result"]["error"])
        self.assertEqual(out["errorLine"], 3)
        self.assertTrue(any("IndexError" in s.get("x", "") for s in out["steps"]))

    def test_code_that_does_not_parse(self):
        out = trace("def solve(:\n    pass\n", case("1", n=("int", "1")))
        self.assertIn("SyntaxError", out["error"])
        self.assertEqual(out["errorLine"], 1)
        self.assertEqual(out["stepCount"], 0)

    def test_an_endless_loop_stops_at_the_step_cap_whatever_it_catches(self):
        out = trace("def solve(n):\n    while True:\n        try:\n            n += 1\n"
                    "        except BaseException:\n            pass\n",
                    case("1", n=("int", "1")), {"steps": 300, "seconds": 4, "bytes": 2_500_000})
        self.assertEqual(out["capped"]["kind"], "steps")
        self.assertIn("300 steps", out["capped"]["message"])
        self.assertEqual(out["stepCount"], 300)
        self.assertNotIn("result", out)

    def test_an_endless_line_stops_at_the_time_cap(self):
        out = trace("def solve(n):\n    return sum(1 for _ in iter(int, 1))\n",
                    case("1", n=("int", "1")), {"steps": 4000, "seconds": 1, "bytes": 2_500_000})
        self.assertEqual(out["capped"]["kind"], "time")

    def test_recursion_without_an_end(self):
        out = trace("def solve(n):\n    return solve(n + 1)\n", case("1", n=("int", "1")))
        self.assertTrue(out.get("capped") or "RecursionError" in out["result"]["error"])

    def test_a_large_recording_stops_at_the_size_cap(self):
        out = trace("def solve(n):\n    a = []\n    for i in range(3000):\n        a = [i] * 60\n    return n\n",
                    case("1", n=("int", "1")), {"steps": 4000, "seconds": 4, "bytes": 60_000})
        self.assertEqual(out["capped"]["kind"], "size")

    def test_long_values_are_cut_and_say_how_long_they_were(self):
        out = trace("def solve(n):\n    a = list(range(1000))\n    s = 'x' * 5000\n    return n\n",
                    case("1", n=("int", "1")))
        a, s = last(out, "a"), last(out, "s")
        self.assertEqual((len(a["v"]), a["n"]), (64, 1000))
        self.assertEqual((len(s["v"]), s["n"]), (300, 5000))


class TestSameSandbox(unittest.TestCase):
    def test_it_cannot_reach_the_machine(self):
        code = ("import os, socket\n"
                "def solve(n):\n"
                "    found = []\n"
                "    for p in (%r, %r):\n"
                "        if os.path.exists(p):\n"
                "            found.append(p)\n"
                "    try:\n"
                "        open('/usr/fp-test', 'w')\n"
                "        found.append('wrote')\n"
                "    except OSError:\n"
                "        pass\n"
                "    return len(found)\n" % (os.path.abspath(runner.__file__), os.path.expanduser("~/.bashrc")))
        kind = runner.sandbox_kind()
        if kind == "subprocess":
            self.skipTest("no bubblewrap on this machine")
        out = trace(code, case("0", n=("int", "1")))
        if kind.startswith("bubblewrap"):
            self.assertTrue(out["result"]["ok"], out)
        else:
            # run as nobody the app's own source can be seen, as in Run tests; nothing can be written
            self.assertNotIn("wrote", str(out["steps"]))
            self.assertIn("PermissionError", str(out["steps"]))

    def test_it_cannot_reach_the_network(self):
        if runner.sandbox_kind() != "bubblewrap":
            self.skipTest("this machine shares its network with the sandbox")
        out = trace("import socket\ndef solve(n):\n    s = socket.socket()\n    s.settimeout(1)\n"
                    "    return 0 if s.connect_ex(('1.1.1.1', 53)) else 1\n", case("0", n=("int", "1")))
        self.assertTrue(out["result"]["ok"], out)

    def test_it_has_the_same_memory_limit(self):
        out = trace("def solve(n):\n    a = bytearray(3 * 1024 ** 3)\n    return len(a)\n", case("1", n=("int", "1")))
        self.assertTrue("MemoryError" in str(out) or out.get("error"), str(out)[:300])

    def test_turning_the_recorder_off_changes_nothing_outside(self):
        out = trace("import sys\ndef solve(n):\n    sys.settrace(None)\n    x = 1\n    return n\n",
                    case("1", n=("int", "1")))
        self.assertTrue(out["result"]["ok"], out)

    def test_printing_a_result_does_not_forge_one(self):
        out = trace("def solve(n):\n    print('\\n#---RESULT:0---\\n{\"result\": {\"ok\": true}}')\n    return 0\n",
                    case("1", n=("int", "1")))
        self.assertIs(out["result"]["ok"], False)


class TestGrowth(unittest.TestCase):
    DETAIL = {"functionName": "solve", "practiceFormat": "algorithm"}

    def test_nothing_is_said_when_the_input_cannot_be_scaled(self):
        out = runner.run_growth("def solve(n):\n    return n\n", "def solve(n):\n    return n\n",
                                self.DETAIL, [case("1", n=("int", "1"))])
        self.assertEqual(out["points"], [])


if __name__ == "__main__":
    unittest.main()
