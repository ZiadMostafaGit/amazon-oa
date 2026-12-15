"""The Go, Java and Python language servers behind the editor (lsp.py,
idespecs.py) and Python's checker (pycheck.py). The pieces are tested
everywhere; the servers only where they are installed (the image)."""

import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import idespecs  # noqa: E402
import lsp  # noqa: E402
import pycheck  # noqa: E402


def at(src):
    """'code with § at the cursor' -> (code, line, ch)"""
    i = src.index("§")
    code = src.replace("§", "")
    before = code[:i]
    return code, before.count("\n"), len(before.split("\n")[-1])


class TestPieces(unittest.TestCase):
    def test_documents_keep_your_line_numbers(self):
        code = "func f(a []int) int {\n\treturn len(a)\n}\n"
        text, shift = idespecs.GO.spec.text(code)
        self.assertEqual(text.split("\n")[1:3], code.split("\n")[1:3])
        self.assertTrue(text.startswith("package main; "))
        self.assertEqual(shift, len("package main; "))
        self.assertIn("type TreeNode struct", text)
        jt, js = idespecs.JAVA.spec.text("class Solution {}\n")
        self.assertTrue(jt.startswith("import java.util.*;"))
        self.assertEqual(jt[js:js + 16], "class Solution {")
        self.assertIn("class TreeNode", jt)
        self.assertNotIn("class TreeNode", idespecs.JAVA.spec.text("class TreeNode { int val; }\n")[0].split("runner")[1])

    def test_positions_shift_on_line_one_only(self):
        srv = lsp.Server(idespecs.JavaSpec())
        srv.shift = 10
        self.assertEqual(srv.to_srv(0, 3), {"line": 0, "character": 13})
        self.assertEqual(srv.to_srv(2, 3), {"line": 2, "character": 3})
        code = "a\nb\n"
        self.assertEqual(srv.from_srv({"line": 0, "character": 12}, code), [0, 2])
        self.assertIsNone(srv.from_srv({"line": 0, "character": 4}, code))      # the runner's prefix
        self.assertIsNone(srv.from_srv({"line": 5, "character": 0}, code))      # the runner's suffix

    def test_an_import_in_the_prefix_goes_to_the_top(self):
        srv = lsp.Server(idespecs.JavaSpec())
        srv.shift = 40
        edits = srv.edits("class Solution {}\n", [{"range": {"start": {"line": 0, "character": 19},
                                                             "end": {"line": 0, "character": 20}},
                                                   "newText": "\nimport java.util.concurrent.atomic.AtomicInteger;\n"}])
        self.assertEqual(edits, [{"from": [0, 0], "to": [0, 0],
                                  "text": "import java.util.concurrent.atomic.AtomicInteger;\n"}])
        # anything else touching what isn't yours is refused whole
        self.assertEqual(srv.edits("x\n", [{"range": {"start": {"line": 0, "character": 2},
                                                      "end": {"line": 0, "character": 5}}, "newText": "y"}]), [])

    def test_calls_complete_to_empty_parentheses(self):
        m = lsp._CALL_SNIPPET.match("fill(${1:a}, ${2:val});")
        self.assertTrue(m)
        self.assertEqual(lsp._plain_snippet("fill($1);"), ("fill();", 5))
        self.assertFalse(lsp._CALL_SNIPPET.match("for (${1:int} ${2:i} = 0; i < n; i++) {}"))

    def test_the_untouched_python_starter_is_a_stub(self):
        starter = "from typing import List\n\n\ndef solve(a: List[int],\n          b: int) -> List[int]:\n    # write your code here\n    pass\n"
        self.assertTrue(pycheck._stub(starter, 4))
        self.assertFalse(pycheck._stub("def f(a) -> int:\n    if a:\n        return 1\n", 1))


@unittest.skipUnless(pycheck.RUFF, "ruff is not installed")
class TestRuff(unittest.TestCase):
    def test_likely_bugs_come_with_fixes(self):
        found = pycheck._ruff("def f(a, seen=[]):\n    x = 5\n    if a is []:\n        return 0\n"
                              "    if a == None:\n        return 1\n    return TreeNode(1)\n", True)
        rules = {d["lint"] for d in found}
        self.assertTrue({"B006", "F841", "F632", "E711"} <= rules, rules)
        unused = next(d for d in found if d["lint"] == "F841")
        self.assertEqual((unused["line"], unused["severity"]), (2, "warning"))
        self.assertEqual(unused["fixes"][0]["edits"][0]["from"][0], 1)
        self.assertNotIn("F821", rules)                          # TreeNode is the runner's

    def test_undefined_names_without_pyright(self):
        found = pycheck._ruff("def f(a):\n    return b + TreeNode(1).val\n", False)
        self.assertEqual([(d["lint"], d["line"], d["severity"]) for d in found], [("F821", 2, "error")])


SERVERS = {n: lsp.get(n) for n in ("go", "java", "python")}


def _up(name):
    srv = SERVERS[name]
    if not srv.spec.available():
        return None
    if not srv.ready:
        srv._start()
    return srv if srv.ready else None


@unittest.skipUnless(SERVERS["python"].spec.available(), "pyright is not installed")
class TestPython(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = _up("python")

    def test_completion_knows_the_types(self):
        code, l, c = at("import collections\n\ndef f(root: 'TreeNode'):\n    d = collections.deque()\n    d.app§\n")
        labels = [i["label"] for i in lsp.completions(self.srv, code, l, c)["items"]]
        self.assertEqual(labels[0], "append")
        code, l, c = at("def f(root: 'TreeNode'):\n    return root.§\n")
        labels = [i["label"] for i in lsp.completions(self.srv, code, l, c)["items"]]
        self.assertTrue({"val", "left", "right"} <= set(labels))

    def test_auto_import(self):
        code, l, c = at("def f(a):\n    q = deq§\n")
        it = lsp.completions(self.srv, code, l, c)["items"][0]
        self.assertEqual(it["label"], "deque")
        self.assertIn("from collections import deque", it["edits"][0]["text"])

    def test_check(self):
        d = pycheck.check("def f(a: list[int], seen=[]) -> int:\n    x = 5\n    return a.length + y\n")["diagnostics"]
        msgs = [m["message"] for m in d]
        self.assertTrue(any('"y" is not defined' in m for m in msgs), msgs)
        self.assertTrue(any("length" in m for m in msgs), msgs)
        self.assertTrue(any("[F841]" in m for m in msgs), msgs)
        self.assertTrue(any("[B006]" in m for m in msgs), msgs)
        self.assertEqual(d[0]["severity"], "error")
        starter = "from typing import List, Optional, Any\n\n\ndef solve(prices: List[int]) -> List[int]:\n    # write your code here\n    pass\n"
        self.assertEqual(pycheck.check(starter)["diagnostics"], [])


@unittest.skipUnless(SERVERS["go"].spec.available(), "gopls is not installed")
class TestGo(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = _up("go")

    def test_completion_and_signature(self):
        code, l, c = at("func f(root *TreeNode) int {\n\tvar sb strings.Builder\n\tsb.WriteS§\n\treturn root.Val\n}\n")
        it = lsp.completions(self.srv, code, l, c)["items"][0]
        self.assertEqual((it["label"], it["text"]), ("WriteString", "WriteString()"))
        code, l, c = at("func f(a []int) int {\n\treturn len(strings.Repeat(\"a\", §))\n}\n")
        sig = lsp.signature(self.srv, code, l, c)["signature"]
        self.assertIn("count int", sig["label"])
        self.assertEqual(sig["active"], 1)

    def test_analyzers_find_bugs(self):
        d = lsp.diagnostics(self.srv, "func f(a []int) int {\n\tvar p *TreeNode\n\tif p == nil {\n\t\treturn p.Val\n\t}\n"
                                      "\tfmt.Printf(\"%d\", \"x\")\n\treturn 0\n}\n", timeout=8)
        msgs = [(x["line"], x["message"]) for x in d]
        self.assertTrue(any(ln == 4 and "nil dereference" in m for ln, m in msgs), msgs)
        self.assertTrue(any(ln == 6 and "wrong type" in m for ln, m in msgs), msgs)

    def test_quick_fix(self):
        code = "func f(a []int) int {\n\tx := 5\n\treturn 0\n}\n"
        titles = [a["title"] for a in lsp.actions(self.srv, code, 1, 1)["actions"]]
        self.assertIn("Remove variable x", titles)


@unittest.skipUnless(SERVERS["java"].spec.available(), "jdtls is not installed")
class TestJava(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.srv = _up("java")

    def test_completion(self):
        code, l, c = at("class Solution {\n    public int f(TreeNode root) {\n        Map<Integer, List<Integer>> m = new HashMap<>();\n"
                        "        m.computeIf§\n        return root.val;\n    }\n}\n")
        it = lsp.completions(self.srv, code, l, c)["items"][0]
        self.assertEqual(it["label"], "computeIfAbsent")
        self.assertTrue(it["text"].startswith("computeIfAbsent()"), it["text"])
        code, l, c = at("class Solution {\n    public int f(TreeNode root) {\n        return root.§;\n    }\n}\n")
        labels = [i["label"] for i in lsp.completions(self.srv, code, l, c)["items"]]
        self.assertTrue({"val", "left", "right"} <= set(labels))

    def test_warnings_and_import_fix(self):
        d = lsp.diagnostics(self.srv, "class Solution {\n    public int f(int[] a) {\n        if (a == a) { }\n"
                                      "        String s = null;\n        return s.length();\n    }\n}\n", timeout=8)
        msgs = [(x["line"], x["message"]) for x in d]
        self.assertTrue(any(ln == 3 and "identical" in m for ln, m in msgs), msgs)
        self.assertTrue(any(ln == 5 and "Null pointer" in m for ln, m in msgs), msgs)
        code = "class Solution {\n    public int f(int[] a) {\n        AtomicInteger x = new AtomicInteger();\n        return x.get();\n    }\n}\n"
        acts = lsp.actions(self.srv, code, 2, 10)["actions"]
        imp = next(a for a in acts if a["title"].startswith("Import 'AtomicInteger'"))
        self.assertEqual(imp["edits"], [{"from": [0, 0], "to": [0, 0],
                                         "text": "import java.util.concurrent.atomic.AtomicInteger;\n"}])
        self.assertFalse(any(a["title"].startswith("Add Javadoc") for a in acts))


if __name__ == "__main__":
    unittest.main()
