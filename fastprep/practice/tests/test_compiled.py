"""Java, Rust and Go: types, starters, and the sandboxed compile-and-run.

The run tests need the compiler; each class skips itself on a machine
without one (the Docker image has both)."""
import os, sys, unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import compiled, golang, java, rust, runner  # noqa: E402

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

    def test_go_types(self):
        self.assertEqual(golang.go_type("int[][]"), "[][]int")
        self.assertEqual(golang.go_type("List<List<String>>"), "[][]string")
        self.assertEqual(golang.go_type("TreeNode"), "*TreeNode")
        self.assertEqual(golang.go_type("ListNode[]"), "[]*ListNode")
        self.assertEqual(golang.go_type("char[][]"), "[][]byte")
        self.assertEqual(golang.go_type("long"), "int")
        self.assertEqual(golang.read_expr("int[][]"), "fpzVec(func() []int { return fpzVec(func() int { return fpzInt() }) })")
        self.assertFalse(golang.supported(det("f", [("x", "JsSteps")], "int")))

    def test_go_prepare_keeps_line_numbers(self):
        t, shift, autos = golang.prepare("func f(a []int) int {\n    sort.Ints(a)\n    return a[0]\n}\n")
        self.assertTrue(t.startswith('package main; import ("sort"); func f('))
        self.assertEqual(t.split("\n")[1], "    sort.Ints(a)")          # line 2 is still line 2
        self.assertEqual(autos, ["sort"])
        t, _, autos = golang.prepare('import "fmt"\n\nfunc f() int { return 1 }\n')
        self.assertIn('import _ "fmt"', t)                           # unused: blank, not an error
        t, shift, autos = golang.prepare("// strings.Split\ntype heap []int\nfunc f() {}\n")
        self.assertEqual(autos, [])                                  # comments, and your own heap type
        t, _, _ = golang.prepare("func main() {}\nfunc f() {}\n")
        self.assertIn("func fpzUserMain()", t)
        self.assertNotIn("func fpzUserMain()", golang.prepare("func main() {}\n", judge=False)[0])

    def test_starters(self):
        d = det("maxProfit", [("prices", "int[]"), ("root", "TreeNode")], "long")
        self.assertIn("public long maxProfit(int[] prices, TreeNode root) {", java.starter(d))
        r = rust.starter(d)
        self.assertIn("pub fn max_profit(prices: Vec<i32>, root: Option<Rc<RefCell<TreeNode>>>) -> i64 {", r)
        self.assertIn("use std::rc::Rc;", r)
        g = golang.starter(d)
        self.assertIn("func maxProfit(prices []int, root *TreeNode) int {", g)
        self.assertIn("type TreeNode struct {", g)
        self.assertIn("func f(len_ int, range_ string) bool {",
                      golang.starter(det("f", [("len", "int"), ("range", "String")], "boolean")))

    def test_rust_output_markers_attribute_prints(self):
        out = ("\n#---START:n1:0---\nhello\n\n#---CASE:n1:0---{\"ms\":1.0,\"got\":2}\n"
               "\n#---START:n1:1---\nx\n#---CASE:n1:1---{\"ms\":1.0,\"got\":4}\n")
        found, rest = compiled.parse_cases(out, "n1")
        self.assertEqual(found[0]["stdout"], "hello\n")
        self.assertEqual(found[1]["stdout"], "x")


class _Run:
    LANG = ""

    def echo(self, t):
        if self.LANG == "go":
            return "func echo(x %s) %s { return x }\n" % (golang.go_type(t), golang.go_type(t))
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
        code = {"go": "func f(n int) int { if n == 3 { a := []int{}; return a[n] }; fmt.Println(\"n=\", n); return n * 2 }",
                "rust": "impl Solution { pub fn f(n: i32) -> i32 { if n == 3 { let v: Vec<i32> = vec![]; "
                        "return v[n as usize]; } println!(\"n={}\", n); n * 2 } }",
                "java": "class Solution { public int f(int n) { if (n == 3) { int[] a = new int[0]; "
                        "return a[n]; } System.out.println(\"n=\" + n); return n * 2; } }"}[self.LANG]
        res = compiled.run(self.LANG, code, cases([1, 2, 3, 4]), det("f", [("n", "int")], "int"))["results"]
        self.assertEqual([r.get("ok") for r in res], [True, True, False, True])
        self.assertEqual(res[0]["stdout"].strip().replace(" ", ""), "n=1")
        self.assertIn({"rust": "index", "go": "index out of range"}.get(self.LANG, "ArrayIndexOutOfBounds"),
                      res[2]["error"])

    def test_compile_error_names_the_signature(self):
        code = {"go": "func g(n int) int { return n }",
                "rust": "impl Solution { pub fn g(n: i32) -> i32 { n } }",
                "java": "class Solution { public int g(int n) { return n; } }"}[self.LANG]
        r = compiled.run(self.LANG, code, cases([1]), det("f", [("n", "int")], "int"))
        self.assertIn("The runner calls", r.get("compileError", ""))

    def test_check_underlines_your_line(self):
        code = {"go": "func f(n int) int {\n    x := 1\n    return n + nope\n}\n",
                "rust": "impl Solution {\n    pub fn f(n: i32) -> i32 {\n        n + nope\n    }\n}\n",
                "java": "class Solution {\n  public int f(int n) {\n    return n + nope;\n  }\n}\n"}[self.LANG]
        d = compiled.check(self.LANG, code, det("f", [("n", "int")], "int"))["diagnostics"]
        self.assertTrue(d, d)
        self.assertIn(3, [x["line"] for x in d])

    def test_run_code_with_main(self):
        code = {"go": "func main() {\n    fmt.Println(\"hi\", 6*7)\n}\n",
                "rust": "fn main() { println!(\"hi {}\", 6 * 7); }",
                "java": "public class Main { public static void main(String[] a) { System.out.println(\"hi \" + 6 * 7); } }"}[self.LANG]
        self.assertEqual(compiled.script(self.LANG, code).get("printed"), "hi 42\n")

    THREADS = {
        "go": "func f(n int) int {\n    var wg sync.WaitGroup\n    var mu sync.Mutex\n    s := 0\n"
              "    for i := 1; i <= n; i++ {\n        wg.Add(1)\n        go func(k int) { defer wg.Done(); mu.Lock(); s += k; mu.Unlock() }(i)\n"
              "    }\n    wg.Wait()\n    return s\n}\n",
        "rust": "use std::sync::{Arc, Mutex};\nimpl Solution { pub fn f(n: i32) -> i32 {\n"
                "  let s = Arc::new(Mutex::new(0));\n  let hs: Vec<_> = (1..=n).map(|k| { let s = s.clone(); "
                "std::thread::spawn(move || { *s.lock().unwrap() += k; }) }).collect();\n"
                "  for h in hs { h.join().unwrap(); }\n  let r = *s.lock().unwrap(); r } }\n",
        "java": "class Solution { public int f(int n) throws Exception { int[] s = {0}; Thread[] t = new Thread[n];\n"
                "  for (int i = 0; i < n; i++) { final int k = i + 1; t[i] = new Thread(() -> { synchronized (s) { s[0] += k; } }); t[i].start(); }\n"
                "  for (Thread x : t) x.join(); return s[0]; } }\n",
    }

    def test_real_threads_run(self):
        # concurrency problems need several OS threads: the sandbox must allow them
        res = compiled.run(self.LANG, self.THREADS[self.LANG],
                           [{"id": 1, "inputs": [{"name": "n", "type": "int", "rawValue": "20"}],
                             "outputType": "int", "expectedRaw": "210"}], det("f", [("n", "int")], "int"))
        self.assertTrue(res["results"][0].get("ok"), res)


@unittest.skipUnless(compiled.runnable("rust"), "no rustc here")
class TestRust(_Run, unittest.TestCase):
    LANG = "rust"
    D = det("f", [("a", "int[]")], "int")

    def test_overflow_stops_on_its_line(self):
        code = "impl Solution {\n    pub fn f(a: Vec<i32>) -> i32 {\n        a.iter().fold(0, |s, x| s + x)\n    }\n}\n"
        r = compiled.run("rust", code, [{"id": 1, "inputs": [{"name": "a", "type": "int[]",
                                                               "rawValue": "[2000000000, 2000000000]"}],
                                          "outputType": "int", "expectedRaw": "0"}], self.D)
        err = r["results"][0]["error"]
        self.assertIn("panic on line 3: attempt to add with overflow", err)
        self.assertIn("i64", err)

    def test_diagnostics_have_spans_notes_and_fixes(self):
        code = ("impl Solution {\n    pub fn f(a: Vec<i32>) -> i32 {\n        let v = a;\n"
                "        let w = v;\n        v.len() as i32 + w.len() as i32\n    }\n}\n")
        d = compiled.check("rust", code, self.D)["diagnostics"]
        moved = [x for x in d if "borrow of moved value" in x["message"]]
        self.assertEqual(len(moved), 1, d)
        m = moved[0]
        self.assertEqual((m["line"], m["col"], m["endLine"], m["endCol"]), (5, 9, 5, 10))
        self.assertIn("line 4: value moved here", m["message"])
        self.assertEqual(m["fixes"][0]["edits"], [{"from": [3, 17], "to": [3, 17], "text": ".clone()"}])

    def test_untouched_starter_is_quiet(self):
        d = compiled.check("rust", rust.starter(self.D), self.D)["diagnostics"]
        self.assertEqual(d, [])

    @unittest.skipUnless(compiled.CLIPPY, "no clippy-driver here")
    def test_clippy_finds_bugs_and_offers_fixes(self):
        code = ("impl Solution {\n    pub fn f(a: Vec<i32>) -> i32 {\n        if a.len() == 0 { return 0; }\n"
                "        if a[0] == a[0] { return 1; }\n        return 2;\n    }\n}\n")
        d = compiled.check("rust", code, self.D)["diagnostics"]
        by = {x.get("lint"): x for x in d}
        self.assertEqual(by["clippy::eq_op"]["severity"], "error")
        self.assertEqual(by["clippy::len_zero"]["fixes"][0]["edits"][0]["text"], "a.is_empty()")
        self.assertIn("clippy::needless_return", by)


@unittest.skipUnless(compiled.runnable("java"), "no JDK here")
class TestJava(_Run, unittest.TestCase):
    LANG = "java"


@unittest.skipUnless(compiled.runnable("go"), "no Go toolchain here")
class TestGo(_Run, unittest.TestCase):
    LANG = "go"

    def test_deadlock_is_named(self):
        code = "func f(n int) int {\n    ch := make(chan int)\n    ch <- n\n    return <-ch\n}\n"
        res = compiled.run("go", code, cases([1, 2]), det("f", [("n", "int")], "int"))["results"]
        self.assertFalse(res[0]["ok"])
        self.assertIn("deadlock", res[0]["error"])

    def test_check_points_at_line_one_columns_you_see(self):
        d = compiled.check("go", "func f(n int) int { return nope }\n", det("f", [("n", "int")], "int"))["diagnostics"]
        self.assertEqual((d[0]["line"], d[0]["col"]), (1, 28))

    def test_tree_and_list_helpers_and_auto_imports(self):
        code = ("func f(root *TreeNode) []int {\n    var out []int\n    var walk func(*TreeNode)\n"
                "    walk = func(n *TreeNode) { if n == nil { return }; walk(n.Left); out = append(out, n.Val); walk(n.Right) }\n"
                "    walk(root)\n    sort.Sort(sort.Reverse(sort.IntSlice(out)))\n    return out\n}\n")
        r = compiled.run("go", code, [{"id": 1, "inputs": [{"name": "root", "type": "TreeNode", "rawValue": "[2, 1, 3]"}],
                                       "outputType": "int[]", "expectedRaw": "[3, 2, 1]"}],
                         det("f", [("root", "TreeNode")], "int[]"))
        self.assertTrue(r["results"][0]["ok"], r)


@unittest.skipUnless(runner.HAS_CPP if hasattr(runner, "HAS_CPP") else True, "no g++ here")
class TestCppThreads(unittest.TestCase):
    def test_std_thread_runs(self):
        code = ("int f(int n) {\n    atomic<int> s{0};\n    vector<thread> ts;\n"
                "    for (int k = 1; k <= n; k++) ts.emplace_back([&s, k] { s += k; });\n"
                "    for (auto& t : ts) t.join();\n    return s;\n}\n")
        r = runner.run_cpp(code, [{"id": 1, "inputs": [{"name": "n", "type": "int", "rawValue": "20"}],
                                   "outputType": "int", "expectedRaw": "210"}], det("f", [("n", "int")], "int"))
        if r.get("compileError") and "g++" in (r.get("error") or ""):
            self.skipTest("no g++")
        self.assertTrue(r["results"][0].get("ok"), r)


if __name__ == "__main__":
    unittest.main()
