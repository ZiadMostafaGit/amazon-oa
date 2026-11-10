"""C++ support: starter code, the program the sandbox compiles, and the
round trip of values between Python (where the cases live) and C++.

The bank declares Java types for every example (int[], String[][],
List<Integer>, TreeNode, ...). Each one maps to a C++ type here, so the
starter's signature and the harness that calls it always agree.

Values cross into C++ as a whitespace token stream that needs no parser:
numbers as numbers, booleans as 0/1, chars as their code, strings as
"<bytes> <raw bytes>", lists as "<count> <items...>", trees as level order
with "#" for a missing child. Results come back as JSON, one line per case,
behind a per-run nonce, so whatever the user prints cannot fake a verdict.
"""

from __future__ import annotations

import json
import math
import re

import parsing

SCALAR = {
    "int": "int", "Integer": "int",
    "long": "long long", "Long": "long long",
    "double": "double", "Double": "double",
    "float": "float", "Float": "float",
    "boolean": "bool", "Boolean": "bool",
    "char": "char", "Character": "char",
    "String": "string",
    "TreeNode": "TreeNode*", "ListNode": "ListNode*",
    "ListNode[]": "vector<ListNode*>",
}

DEFAULT_RETURN = {
    "int": "0", "long long": "0", "double": "0.0", "float": "0.0f",
    "bool": "false", "char": "'a'", "string": '""',
    "TreeNode*": "nullptr", "ListNode*": "nullptr",
}


def cpp_type(t: str) -> str:
    t = (t or "").strip()
    if t in SCALAR:
        return SCALAR[t]
    el = parsing.element_type(t)
    if el is not None:
        inner = cpp_type(el)
        return "vector<%s>" % inner
    raise ValueError("no C++ type for %r" % t)


def supported(detail: dict) -> bool:
    ex = (detail.get("examples") or [None])[0]
    if not ex or detail.get("practiceFormat") == "tabular":
        return False
    try:
        for i in ex.get("inputText") or []:
            cpp_type(i.get("inputType"))
        cpp_type(ex.get("outputType"))
    except ValueError:
        return False
    return True


def _param(name: str, t: str) -> str:
    ct = cpp_type(t)
    if ct.startswith("vector") or ct == "string":
        return "%s& %s" % (ct, name)
    return "%s %s" % (ct, name)


def _ident(name: str, i: int) -> str:
    name = re.sub(r"\W", "_", name or "") or "arg%d" % i
    return name if not name[0].isdigit() else "_" + name


def signature(detail: dict) -> tuple[str, list, str]:
    ex = (detail.get("examples") or [{}])[0]
    params = [(_ident(i.get("inputName"), n), i.get("inputType"))
              for n, i in enumerate(ex.get("inputText") or [])]
    return detail.get("functionName") or "solve", params, ex.get("outputType") or "int"


def starter(detail: dict) -> str:
    fname, params, out = signature(detail)
    ret = cpp_type(out)
    body_ret = DEFAULT_RETURN.get(ret, "{}")
    uses = " ".join(cpp_type(t) for _, t in params) + " " + ret
    lines = ["#include <bits/stdc++.h>", "using namespace std;", ""]
    if "TreeNode" in uses:
        lines += ["// TreeNode is provided by the runner:",
                  "//   struct TreeNode { int val; TreeNode *left, *right; };", ""]
    if "ListNode" in uses:
        lines += ["// ListNode is provided by the runner:",
                  "//   struct ListNode { int val; ListNode *next; };", ""]
    lines += ["%s %s(%s) {" % (ret, fname, ", ".join(_param(n, t) for n, t in params)),
              "    // write your code here",
              "    return %s;" % body_ret,
              "}", ""]
    return "\n".join(lines)


# --------------------------------------------------------------------------
# Python value -> token stream
# --------------------------------------------------------------------------
def encode(value, t: str, out: list) -> None:
    t = (t or "").strip()
    if t == "TreeNode":
        flat = parsing.encode_tree(value) if value is not None else []
        out.append(str(len(flat)))
        out.extend("#" if v is None else str(int(v)) for v in flat)
        return
    if t == "ListNode":
        flat = parsing.encode_linked_list(value) if value is not None else []
        out.append(str(len(flat)))
        out.extend(str(int(v)) for v in flat)
        return
    if t == "ListNode[]":
        value = value or []
        out.append(str(len(value)))
        for v in value:
            encode(v, "ListNode", out)
        return
    el = parsing.element_type(t)
    if el is not None:
        value = value or []
        out.append(str(len(value)))
        for v in value:
            encode(v, el, out)
        return
    ct = SCALAR.get(t)
    if ct in ("int", "long long"):
        out.append(str(int(value or 0)))
    elif ct in ("double", "float"):
        out.append(repr(float(value or 0.0)))
    elif ct == "bool":
        out.append("1" if value else "0")
    elif ct == "char":
        s = value if isinstance(value, str) else str(value)
        out.append(str(ord(s[0]) if s else 0))
    else:                                   # string: byte count, then the bytes
        b = ("" if value is None else str(value))
        out.append("%d %s" % (len(b.encode("utf-8")), b))


def encode_case(case: dict) -> str:
    """One case's arguments, parsed from the bank's text, as tokens."""
    out = []
    for i in case["inputs"]:
        encode(parsing.parse_value(i["rawValue"], i["type"]), i["type"], out)
    return " ".join(out)


# --------------------------------------------------------------------------
# the program
# --------------------------------------------------------------------------
PRELUDE = r"""#include <bits/stdc++.h>
using namespace std;
struct ListNode { int val; ListNode *next;
  ListNode() : val(0), next(nullptr) {}
  ListNode(int x) : val(x), next(nullptr) {}
  ListNode(int x, ListNode *n) : val(x), next(n) {} };
struct TreeNode { int val; TreeNode *left, *right;
  TreeNode() : val(0), left(nullptr), right(nullptr) {}
  TreeNode(int x) : val(x), left(nullptr), right(nullptr) {}
  TreeNode(int x, TreeNode *l, TreeNode *r) : val(x), left(l), right(r) {} };
"""

HARNESS = r"""
namespace fp_h {
static void rd(int &x) { long long v; std::cin >> v; x = (int)v; }
static void rd(long long &x) { std::cin >> x; }
static void rd(double &x) { std::string s; std::cin >> s; x = std::stod(s); }
static void rd(float &x) { std::string s; std::cin >> s; x = std::stof(s); }
static void rd(bool &x) { int v; std::cin >> v; x = v != 0; }
static void rd(char &x) { int v; std::cin >> v; x = (char)v; }
static void rd(std::string &x) { size_t n; std::cin >> n; std::cin.get();
  x.assign(n, '\0'); if (n) std::cin.read(&x[0], n); }
static void rd(ListNode *&x) { size_t n; std::cin >> n; ListNode d, *t = &d;
  for (size_t i = 0; i < n; i++) { int v; std::cin >> v; t->next = new ListNode(v); t = t->next; }
  x = d.next; }
static void rd(TreeNode *&x) { size_t n; std::cin >> n; std::vector<TreeNode*> v(n, nullptr);
  for (size_t i = 0; i < n; i++) { std::string s; std::cin >> s; if (s != "#") v[i] = new TreeNode(std::stoi(s)); }
  x = n ? v[0] : nullptr; size_t k = 1;
  for (size_t i = 0; i < n && k < n; i++) { if (!v[i]) continue;
    if (k < n) v[i]->left = v[k++]; if (k < n) v[i]->right = v[k++]; } }
template <class T> static void rd(std::vector<T> &x) { size_t n; std::cin >> n; x.resize(n);
  for (size_t i = 0; i < n; i++) { T v; rd(v); x[i] = v; } }

static void js(std::ostream &o, const std::string &s) { o << '"';
  for (unsigned char c : s) { switch (c) { case '"': o << "\\\""; break; case '\\': o << "\\\\"; break;
    case '\n': o << "\\n"; break; case '\t': o << "\\t"; break; case '\r': o << "\\r"; break;
    default: if (c < 0x20) { char b[8]; snprintf(b, 8, "\\u%04x", c); o << b; } else o << c; } }
  o << '"'; }
static void wr(std::ostream &o, int x) { o << x; }
static void wr(std::ostream &o, long x) { o << x; }
static void wr(std::ostream &o, long long x) { o << x; }
static void wr(std::ostream &o, unsigned x) { o << x; }
static void wr(std::ostream &o, unsigned long x) { o << x; }
static void wr(std::ostream &o, unsigned long long x) { o << x; }
static void wr(std::ostream &o, double x) { if (std::isnan(x) || std::isinf(x)) { o << '"' << x << '"'; return; }
  char b[40]; snprintf(b, 40, "%.17g", x); std::string s(b);
  if (s.find_first_of(".eE") == std::string::npos) s += ".0"; o << s; }
static void wr(std::ostream &o, float x) { wr(o, (double)x); }
static void wr(std::ostream &o, bool x) { o << (x ? "true" : "false"); }
static void wr(std::ostream &o, char x) { js(o, std::string(1, x)); }
static void wr(std::ostream &o, const std::string &x) { js(o, x); }
static void wr(std::ostream &o, const char *x) { js(o, x ? std::string(x) : std::string()); }
static void wr(std::ostream &o, ListNode *h) { o << '['; std::set<ListNode*> seen; bool f = true;
  while (h && !seen.count(h) && seen.size() < 200000) { seen.insert(h); if (!f) o << ','; f = false; o << h->val; h = h->next; }
  o << ']'; }
static void wr(std::ostream &o, TreeNode *r) { std::vector<TreeNode*> q{r}; std::vector<std::string> out;
  for (size_t i = 0; i < q.size() && q.size() < 400000; i++) { if (!q[i]) { out.push_back("null"); continue; }
    out.push_back(std::to_string(q[i]->val)); q.push_back(q[i]->left); q.push_back(q[i]->right); }
  while (!out.empty() && out.back() == "null") out.pop_back();
  o << '['; for (size_t i = 0; i < out.size(); i++) { if (i) o << ','; o << out[i]; } o << ']'; }
template <class T> static void wr(std::ostream &o, const std::vector<T> &v) { o << '[';
  for (size_t i = 0; i < v.size(); i++) { if (i) o << ','; wr(o, (T)v[i]); } o << ']'; }
template <class T> static void wr(std::ostream &o, const std::deque<T> &v) { wr(o, std::vector<T>(v.begin(), v.end())); }
template <class T> static void wr(std::ostream &o, const std::list<T> &v) { wr(o, std::vector<T>(v.begin(), v.end())); }
template <class T, size_t N> static void wr(std::ostream &o, const std::array<T, N> &v) { wr(o, std::vector<T>(v.begin(), v.end())); }
template <class A, class B> static void wr(std::ostream &o, const std::pair<A, B> &p) { o << '['; wr(o, p.first); o << ','; wr(o, p.second); o << ']'; }

static void emit(const char *tag, int idx, const std::string &body) {
  std::string line = std::string("\n") + tag + std::to_string(idx) + "---" + body + "\n";
  fwrite(line.data(), 1, line.size(), stdout); fflush(stdout); }
}

int main() {
  std::ios::sync_with_stdio(false);
  int T; if (!(std::cin >> T)) return 0;
  std::streambuf *real = std::cout.rdbuf();
  for (int fp_case = 0; fp_case < T; fp_case++) {
@@READ@@
    std::ostringstream fp_out, fp_res;
    std::cout.rdbuf(fp_out.rdbuf());
    std::string fp_err;
    bool fp_ok = true;
    auto fp_t0 = std::chrono::steady_clock::now();
    try {
      auto fp_r = @@CALL@@;
      fp_h::wr(fp_res, fp_r);
    } catch (const std::exception &e) { fp_ok = false; fp_err = std::string("uncaught exception: ") + e.what(); }
      catch (...) { fp_ok = false; fp_err = "uncaught exception (not derived from std::exception)"; }
    double fp_ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - fp_t0).count();
    std::cout.rdbuf(real);
    std::ostringstream line;
    line << "{\"ms\":" << fp_ms << ",\"stdout\":"; fp_h::js(line, fp_out.str().substr(0, 20000));
    if (fp_ok) line << ",\"got\":" << fp_res.str(); else { line << ",\"error\":"; fp_h::js(line, fp_err); }
    line << "}";
    fp_h::emit("#---CASE:@@NONCE@@:", fp_case, line.str());
  }
  return 0;
}
"""

_CLASS_RE = re.compile(r"\b(class|struct)\s+Solution\b")


def program(code: str, detail: dict, nonce: str) -> str:
    fname, params, _ = signature(detail)
    reads = []
    for n, (_, t) in enumerate(params):
        reads.append("    %s fp_a%d{}; fp_h::rd(fp_a%d);" % (cpp_type(t), n, n))
    args = ", ".join("fp_a%d" % n for n in range(len(params)))
    call = ("Solution().%s(%s)" if _CLASS_RE.search(code) else "%s(%s)") % (fname, args)
    return (PRELUDE + '#line 1 "solution.cpp"\n' + code + '\n#line 1 "harness.cpp"\n' +
            HARNESS.replace("@@READ@@", "\n".join(reads))
                   .replace("@@CALL@@", call)
                   .replace("@@NONCE@@", nonce))


# --------------------------------------------------------------------------
# C++ JSON -> Python values the comparison code already understands
# --------------------------------------------------------------------------
def decode(value, t: str):
    t = (t or "").strip()
    if t == "TreeNode":
        return parsing.build_tree(value or [])
    if t == "ListNode":
        return parsing.build_linked_list(value or [])
    if t == "ListNode[]":
        return [parsing.build_linked_list(v or []) for v in (value or [])]
    if isinstance(value, str) and parsing.base_type(t) in parsing.REAL_TYPES:
        try:
            return float(value)
        except ValueError:
            return math.nan
    return value


def parse_cases(stdout: str, nonce: str) -> tuple[dict, str]:
    """{case index: result json} and whatever the program printed outside them."""
    tag = "#---CASE:%s:" % nonce
    found, rest = {}, []
    for line in stdout.split("\n"):
        if line.startswith(tag):
            head, _, body = line[len(tag):].partition("---")
            try:
                found[int(head)] = json.loads(body)
            except (ValueError, json.JSONDecodeError):
                pass
        else:
            rest.append(line)
    return found, "\n".join(rest).strip()
