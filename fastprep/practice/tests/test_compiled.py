"""Java and Rust: types, starters, and the sandboxed compile-and-run.

The run tests need the compiler; each class skips itself on a machine
without one (the Docker image has both)."""
import os, sys, unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import compiled, java, rust  # noqa: E402

TYPES = [("int", "-42"), ("long", "9000000000"), ("double", "2.5"), ("boolean", "true"),
         ("char", '"z"'), ("String", '"a \\"q\\" ü"'), ("String", '""'), ("int[]", "[3, -1, 2]"),
         ("int[]", "[]"), ("long[]", "[1, 9000000000]"), ("double[]", "[0.5]"),
         ("boolean[]", "[true, false]"), ("char[]", '["a", "b"]'), ("String[]", '["a b", ""]'),
         ("int[][]", "[[1, 2], [], [3]]"), ("String[][]", '[["x"], ["y", "z"]]'),
         ("char[][]", '[["a"], ["c"]]'), ("int[][][]", "[[[1], [2, 3]], []]"),
         ("List<Integer>", "[1, 2]"), ("List<List<String>>", '[["a"], []]'),
         ("TreeNode", "[1, 2, 3, null, 4]"), ("TreeNode", "[]"), ("ListNode", "[1, 2, 3]"),
         ("ListNode", "[]"), ("ListNode[]", "[[1, 4], [2], []]")]


def det(fn, inputs, out):
    return {"functionName": fn, "examples": [{
        "inputText": [{"inputName": n, "inputType": t} for n, t in inputs], "outputType": out}]}


def cases(vals, double=True):
    return [{"id": i, "inputs": [{"name": "n", "type": "int", "rawValue": str(v)}],
             "outputType": "int", "expectedRaw": str(v * 2)} for i, v in enumerate(vals)]


class TestTypes(unittest.TestCase):
    def test_rust_types(self):
        self.assertEqual(rust.rust_type("int[][]"), "Vec<Vec<i32>>")
        self.assertEqual(rust.rust_type("List<List<String>>"), "Vec<Vec<String>>")
        self.assertEqual(rust.rust_type("TreeNode"), "Option<Rc<RefCell<TreeNode>>>")
        self.assertEqual(rust.rust_type("ListNode[]"), "Vec<Option<Box<ListNode>>>")
        self.assertEqual(rust.snake("minimumGridInconvenience"), "minimum_grid_inconvenience")
        self.assertEqual(rust.snake("getLCA"), "get_lca")

    def test_starters(self):
        d = det("maxProfit", [("prices", "int[]"), ("root", "TreeNode")], "long")
        self.assertIn("public long maxProfit(int[] prices, TreeNode root) {", java.starter(d))
        r = rust.starter(d)
        self.assertIn("pub fn max_profit(prices: Vec<i32>, root: Option<Rc<RefCell<TreeNode>>>) -> i64 {", r)
        self.assertIn("use std::rc::Rc;", r)

    def test_rust_output_markers_attribute_prints(self):
        out = ("\n#---START:n1:0---\nhello\n\n#---CASE:n1:0---{\"ms\":1.0,\"got\":2}\n"
               "\n#---START:n1:1---\nx\n#---CASE:n1:1---{\"ms\":1.0,\"got\":4}\n")
        found, rest = compiled.parse_cases(out, "n1")
        self.assertEqual(found[0]["stdout"], "hello\n")
        self.assertEqual(found[1]["stdout"], "x")


class _Run:
    LANG = ""

    def echo(self, t):
        if self.LANG == "rust":
            rt = rust.rust_type(t)
            return "use std::rc::Rc;\nuse std::cell::RefCell;\nimpl Solution { pub fn echo(x: %s) -> %s { x } }\n" % (rt, rt)
        return "class Solution { public %s echo(%s x) { return x; } }\n" % (t, t)

    def test_every_type_round_trips(self):
        for t, raw in TYPES:
            r = compiled.run(self.LANG, self.echo(t), [{
                "id": 1, "inputs": [{"name": "x", "type": t, "rawValue": raw}],
                "outputType": t, "expectedRaw": raw}], det("echo", [("x", t)], t))
            self.assertTrue(r["results"][0].get("ok"), (t, raw, r))

    def test_crash_then_the_rest_still_run(self):
        code = {"rust": "impl Solution { pub fn f(n: i32) -> i32 { if n == 3 { let v: Vec<i32> = vec![]; "
                        "return v[n as usize]; } println!(\"n={}\", n); n * 2 } }",
                "java": "class Solution { public int f(int n) { if (n == 3) { int[] a = new int[0]; "
                        "return a[n]; } System.out.println(\"n=\" + n); return n * 2; } }"}[self.LANG]
        res = compiled.run(self.LANG, code, cases([1, 2, 3, 4]), det("f", [("n", "int")], "int"))["results"]
        self.assertEqual([r.get("ok") for r in res], [True, True, False, True])
        self.assertEqual(res[0]["stdout"].strip(), "n=1")
        self.assertIn("index" if self.LANG == "rust" else "ArrayIndexOutOfBounds", res[2]["error"])

    def test_compile_error_names_the_signature(self):
        code = {"rust": "impl Solution { pub fn g(n: i32) -> i32 { n } }",
                "java": "class Solution { public int g(int n) { return n; } }"}[self.LANG]
        r = compiled.run(self.LANG, code, cases([1]), det("f", [("n", "int")], "int"))
        self.assertIn("The runner calls", r.get("compileError", ""))

    def test_check_underlines_your_line(self):
        code = {"rust": "impl Solution {\n    pub fn f(n: i32) -> i32 {\n        n + nope\n    }\n}\n",
                "java": "class Solution {\n  public int f(int n) {\n    return n + nope;\n  }\n}\n"}[self.LANG]
        d = compiled.check(self.LANG, code, det("f", [("n", "int")], "int"))["diagnostics"]
        self.assertTrue(d, d)
        self.assertEqual(d[0]["line"], 3)

    def test_run_code_with_main(self):
        code = {"rust": "fn main() { println!(\"hi {}\", 6 * 7); }",
                "java": "public class Main { public static void main(String[] a) { System.out.println(\"hi \" + 6 * 7); } }"}[self.LANG]
        self.assertEqual(compiled.script(self.LANG, code).get("printed"), "hi 42\n")


@unittest.skipUnless(compiled.runnable("rust"), "no rustc here")
class TestRust(_Run, unittest.TestCase):
    LANG = "rust"


@unittest.skipUnless(compiled.runnable("java"), "no JDK here")
class TestJava(_Run, unittest.TestCase):
    LANG = "java"


if __name__ == "__main__":
    unittest.main()
