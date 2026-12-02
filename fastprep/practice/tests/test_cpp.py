"""C++: the type mapping, the starter, and the sandboxed compile-and-run."""
import os, shutil, sys, time, unittest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)
import cpp, languages, runner  # noqa: E402


def det(fn, inputs, out):
    return {"functionName": fn, "examples": [{
        "inputText": [{"inputName": n, "inputType": t} for n, t in inputs], "outputType": out}]}


def case(i, inputs, out_t, exp):
    return {"id": i, "inputs": [{"name": n, "type": t, "rawValue": v} for n, t, v in inputs],
            "outputType": out_t, "expectedRaw": exp}


class TestTypes(unittest.TestCase):
    def test_every_bank_type_maps(self):
        self.assertEqual(cpp.cpp_type("int[][]"), "vector<vector<int>>")
        self.assertEqual(cpp.cpp_type("List<List<String>>"), "vector<vector<string>>")
        self.assertEqual(cpp.cpp_type("long[]"), "vector<long long>")
        self.assertEqual(cpp.cpp_type("ListNode[]"), "vector<ListNode*>")
        self.assertEqual(cpp.cpp_type("TreeNode"), "TreeNode*")
        self.assertEqual(cpp.cpp_type("boolean[]"), "vector<bool>")

    def test_starter_signature(self):
        s = cpp.starter(det("solve", [("nums", "int[]"), ("k", "int"), ("s", "String")], "long"))
        self.assertIn("long long solve(vector<int>& nums, int k, string& s) {", s)
        self.assertIn("return 0;", s)

    def test_tokens_round_trip_strings_with_spaces(self):
        tok = cpp.encode_case(case(1, [("s", "String", '"a b\\nc"'), ("a", "int[]", "[1, -2]")], "int", "0"))
        self.assertEqual(tok, "5 a b\nc 2 1 -2")

    def test_catalogue_offers_cpp_after_python(self):
        ids = [l["id"] for l in languages.catalogue(det("f", [("a", "int[]")], "int"))]
        self.assertEqual(ids[:2], ["python", "cpp"])


@unittest.skipUnless(shutil.which("g++"), "no g++ on this machine")
class TestCppRunner(unittest.TestCase):
    D = det("f", [("a", "int[]"), ("s", "String")], "long")

    def test_pass_fail_and_per_case_stdout(self):
        code = 'long long f(vector<int>& a, string& s){ cout << "n=" << a.size(); long long t = s.size(); for (int x : a) t += x; return t; }'
        r = runner.run_cpp(code, [case(1, [("a", "int[]", "[1,2,3]"), ("s", "String", '"hi"')], "long", "8"),
                                  case(2, [("a", "int[]", "[]"), ("s", "String", '""')], "long", "1")], self.D)
        self.assertEqual([x["ok"] for x in r["results"]], [True, False])
        self.assertEqual(r["results"][0]["stdout"], "n=3")
        self.assertEqual(r["results"][1]["got"], "0")

    def test_class_solution_and_trees(self):
        d = det("inorder", [("root", "TreeNode")], "List<Integer>")
        code = ("class Solution { public: vector<int> r; void go(TreeNode* n){ if(!n) return; go(n->left); "
                "r.push_back(n->val); go(n->right);} vector<int> inorder(TreeNode* root){ go(root); return r; } };")
        r = runner.run_cpp(code, [case(1, [("root", "TreeNode", "[1,null,2,3]")], "List<Integer>", "[1,3,2]")], d)
        self.assertTrue(r["results"][0]["ok"], r)

    def test_a_crash_does_not_hide_the_other_cases(self):
        d = det("rev", [("h", "ListNode"), ("k", "int")], "ListNode")
        code = ("ListNode* rev(ListNode* h, int k){ if (k == 7) { volatile int* p = nullptr; *p = 1; } "
                "ListNode* p = nullptr; while (h) { auto n = h->next; h->next = p; p = h; h = n; } return p; }")
        r = runner.run_cpp(code, [case(1, [("h", "ListNode", "[1,2,3]"), ("k", "int", "1")], "ListNode", "[3,2,1]"),
                                  case(2, [("h", "ListNode", "[1]"), ("k", "int", "7")], "ListNode", "[1]"),
                                  case(3, [("h", "ListNode", "[4,5]"), ("k", "int", "1")], "ListNode", "[5,4]")], d)
        res = r["results"]
        self.assertEqual([x["ok"] for x in res], [True, False, True])
        self.assertIn("segmentation fault", res[1]["error"])

    def test_compile_error_points_at_the_users_line(self):
        r = runner.run_cpp("long long f(vector<int>& a, string& s) {\n  return x;\n}",
                           [case(1, [("a", "int[]", "[1]"), ("s", "String", '"a"')], "long", "1")], self.D)
        self.assertIn("solution.cpp:2", r["compileError"])

    def test_a_fork_bomb_stops_at_the_process_cap(self):
        # threads count as processes, so concurrency problems need RLIMIT_NPROC > 0;
        # what must still hold is that forking forever hits the cap and fails
        code = ('#include <unistd.h>\nlong long f(vector<int>& a, string& s){\n'
                '  int n = 0;\n  for (; n < 100000; n++) { pid_t p = fork(); if (p < 0) break;\n'
                '    if (p == 0) { close(1); close(2); usleep(300000); _exit(0); } }\n'
                '  return n < 100000 ? 1 : 2; }')
        r = runner.run_cpp(code, [case(1, [("a", "int[]", "[]"), ("s", "String", '""')], "long", "1")], self.D)
        self.assertTrue(r["results"][0]["ok"], r)
        time.sleep(0.5)                       # let the children exit before the next test

    def test_check_underlines_typos_and_wrong_members(self):
        code = "long long f(vector<int>& a, string& s) {\n  dequ<int> q;\n  stack<int> st; st.push_front(1);\n  return 0;\n}"
        d = runner.check_cpp(code, self.D)["diagnostics"]
        lines = {x["line"] for x in d if x["severity"] == "error"}
        self.assertIn(2, lines)
        self.assertIn(3, lines)
        self.assertEqual(runner.check_cpp("long long f(vector<int>& a, string& s) { return 0; }", self.D)["diagnostics"], [])


if __name__ == "__main__":
    unittest.main()
