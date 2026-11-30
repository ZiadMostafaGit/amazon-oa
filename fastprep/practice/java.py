"""Java support: starter code, the program the sandbox compiles, and the
round trip of values between Python (where the cases live) and Java.

The bank declares Java types for every example, so the starter's signature
uses them as they are. Values travel in the same token stream as C++
(cpp.encode_case) and results come back in the same JSON-per-case lines, so
judging is shared with C++ (compiled.judge).

Your code lives in Solution.java exactly as typed; the standard imports are
put in front of your first line (on that same line, so the line numbers
javac reports are yours). The harness is Main.java.
"""

from __future__ import annotations

import re

import cpp
import parsing

SCALAR = {"int", "long", "double", "float", "boolean", "char", "String",
          "Integer", "Long", "Double", "Float", "Boolean", "Character",
          "TreeNode", "ListNode"}

IMPORTS = ("import java.util.*; import java.util.function.*; import java.util.stream.*; "
           "import java.math.*; import java.io.*; ")

DEFAULT_RETURN = {"int": "0", "long": "0", "double": "0.0", "float": "0f", "boolean": "false",
                  "char": "'a'", "String": '""', "TreeNode": "null", "ListNode": "null"}


def java_type(t: str) -> str:
    t = (t or "").strip()
    if t in SCALAR:
        return t
    if t.endswith("[]"):
        java_type(t[:-2])
        return t
    m = re.fullmatch(r"List<(.+)>", t)
    if m:
        java_type(m.group(1))
        return t
    raise ValueError("no Java type for %r" % t)


def supported(detail: dict) -> bool:
    ex = (detail.get("examples") or [None])[0]
    if not ex or detail.get("practiceFormat") == "tabular":
        return False
    try:
        for i in ex.get("inputText") or []:
            java_type(i.get("inputType"))
        java_type(ex.get("outputType"))
    except ValueError:
        return False
    return True


signature = cpp.signature


def starter(detail: dict) -> str:
    fname, params, out = signature(detail)
    ret = java_type(out)
    uses = " ".join(t for _, t in params) + " " + ret
    lines = []
    if "TreeNode" in uses:
        lines += ["// TreeNode is provided by the runner:",
                  "//   class TreeNode { int val; TreeNode left, right; TreeNode(int val) }", ""]
    if "ListNode" in uses:
        lines += ["// ListNode is provided by the runner:",
                  "//   class ListNode { int val; ListNode next; ListNode(int val) }", ""]
    lines += ["class Solution {",
              "    public %s %s(%s) {" % (ret, fname,
                                         ", ".join("%s %s" % (java_type(t), n) for n, t in params)),
              "        // write your code here",
              "        return %s;" % DEFAULT_RETURN.get(ret, "null"),
              "    }",
              "}", ""]
    return "\n".join(lines)


NODES = """class ListNode { int val; ListNode next;
  ListNode() {} ListNode(int val) { this.val = val; } ListNode(int val, ListNode next) { this.val = val; this.next = next; } }
class TreeNode { int val; TreeNode left, right;
  TreeNode() {} TreeNode(int val) { this.val = val; }
  TreeNode(int val, TreeNode left, TreeNode right) { this.val = val; this.left = left; this.right = right; } }
"""

HARNESS = r"""import java.util.*;
import java.io.*;
import java.nio.charset.StandardCharsets;

public class Main {
  static InputStream in = new BufferedInputStream(System.in, 1 << 16);
  static int peek = -2;
  static int rb() { try { if (peek != -2) { int c = peek; peek = -2; return c; } return in.read(); }
    catch (IOException e) { return -1; } }
  static String tok() { int c = rb(); while (c == ' ' || c == '\n' || c == '\r' || c == '\t') c = rb();
    StringBuilder sb = new StringBuilder(); while (c != -1 && c != ' ' && c != '\n' && c != '\r' && c != '\t') { sb.append((char) c); c = rb(); }
    peek = c; return sb.toString(); }
  static int nI() { return (int) Long.parseLong(tok()); }
  static long nL() { return Long.parseLong(tok()); }
  static double nD() { return Double.parseDouble(tok()); }
  static boolean nB() { return !tok().equals("0"); }
  static char nC() { return (char) Integer.parseInt(tok()); }
  static String nS() { int n = nI(); rb(); peek = -2; byte[] b = new byte[n];
    for (int i = 0; i < n; i++) b[i] = (byte) rb(); return new String(b, StandardCharsets.UTF_8); }
  static ListNode nList() { int n = nI(); ListNode d = new ListNode(0), t = d;
    for (int i = 0; i < n; i++) { t.next = new ListNode(nI()); t = t.next; } return d.next; }
  static TreeNode nTree() { int n = nI(); TreeNode[] v = new TreeNode[n];
    for (int i = 0; i < n; i++) { String s = tok(); if (!s.equals("#")) v[i] = new TreeNode(Integer.parseInt(s)); }
    int k = 1; for (int i = 0; i < n && k < n; i++) { if (v[i] == null) continue;
      if (k < n) v[i].left = v[k++]; if (k < n) v[i].right = v[k++]; }
    return n == 0 ? null : v[0]; }
@@READERS@@
  static void js(StringBuilder o, String s) { o.append('"');
    for (int i = 0; i < s.length(); i++) { char c = s.charAt(i);
      switch (c) { case '"': o.append("\\\""); break; case '\\': o.append("\\\\"); break;
        case '\n': o.append("\\n"); break; case '\r': o.append("\\r"); break; case '\t': o.append("\\t"); break;
        default: if (c < 0x20) o.append(String.format("\\u%04x", (int) c)); else o.append(c); } }
    o.append('"'); }
  static void num(StringBuilder o, double d) {
    if (Double.isNaN(d) || Double.isInfinite(d)) { o.append('"').append(d).append('"'); return; }
    String s = Double.toString(d); o.append(s); }
  static void wr(StringBuilder o, Object x) {
    if (x == null) { o.append("null"); return; }
    if (x instanceof Integer || x instanceof Long || x instanceof Short || x instanceof Byte
        || x instanceof java.math.BigInteger) { o.append(x.toString()); return; }
    if (x instanceof Double) { num(o, (Double) x); return; }
    if (x instanceof Float) { num(o, ((Float) x).doubleValue()); return; }
    if (x instanceof java.math.BigDecimal) { o.append(((java.math.BigDecimal) x).toPlainString()); return; }
    if (x instanceof Boolean) { o.append(((Boolean) x) ? "true" : "false"); return; }
    if (x instanceof Character) { js(o, String.valueOf((char) (Character) x)); return; }
    if (x instanceof CharSequence) { js(o, x.toString()); return; }
    if (x instanceof TreeNode) { wrTree(o, (TreeNode) x); return; }
    if (x instanceof ListNode) { o.append('['); Set<ListNode> seen = Collections.newSetFromMap(new IdentityHashMap<>());
      ListNode h = (ListNode) x; boolean f = true;
      while (h != null && seen.size() < 200000 && seen.add(h)) { if (!f) o.append(','); f = false; o.append(h.val); h = h.next; }
      o.append(']'); return; }
    if (x instanceof int[]) { int[] a = (int[]) x; o.append('['); for (int i = 0; i < a.length; i++) { if (i > 0) o.append(','); o.append(a[i]); } o.append(']'); return; }
    if (x instanceof long[]) { long[] a = (long[]) x; o.append('['); for (int i = 0; i < a.length; i++) { if (i > 0) o.append(','); o.append(a[i]); } o.append(']'); return; }
    if (x instanceof double[]) { double[] a = (double[]) x; o.append('['); for (int i = 0; i < a.length; i++) { if (i > 0) o.append(','); num(o, a[i]); } o.append(']'); return; }
    if (x instanceof float[]) { float[] a = (float[]) x; o.append('['); for (int i = 0; i < a.length; i++) { if (i > 0) o.append(','); num(o, a[i]); } o.append(']'); return; }
    if (x instanceof boolean[]) { boolean[] a = (boolean[]) x; o.append('['); for (int i = 0; i < a.length; i++) { if (i > 0) o.append(','); o.append(a[i] ? "true" : "false"); } o.append(']'); return; }
    if (x instanceof char[]) { char[] a = (char[]) x; o.append('['); for (int i = 0; i < a.length; i++) { if (i > 0) o.append(','); js(o, String.valueOf(a[i])); } o.append(']'); return; }
    if (x instanceof short[]) { short[] a = (short[]) x; o.append('['); for (int i = 0; i < a.length; i++) { if (i > 0) o.append(','); o.append(a[i]); } o.append(']'); return; }
    if (x instanceof Object[]) { Object[] a = (Object[]) x; o.append('['); for (int i = 0; i < a.length; i++) { if (i > 0) o.append(','); wr(o, a[i]); } o.append(']'); return; }
    if (x instanceof Iterable) { o.append('['); boolean f = true; for (Object e : (Iterable<?>) x) { if (!f) o.append(','); f = false; wr(o, e); } o.append(']'); return; }
    js(o, x.toString());
  }
  static void wrTree(StringBuilder o, TreeNode r) { List<TreeNode> q = new ArrayList<>(); q.add(r); List<String> out = new ArrayList<>();
    for (int i = 0; i < q.size() && q.size() < 400000; i++) { TreeNode t = q.get(i); if (t == null) { out.add("null"); continue; }
      out.add(String.valueOf(t.val)); q.add(t.left); q.add(t.right); }
    while (!out.isEmpty() && out.get(out.size() - 1).equals("null")) out.remove(out.size() - 1);
    o.append('['); o.append(String.join(",", out)); o.append(']'); }
  static String describe(Throwable e) {
    String name = e.getClass().getSimpleName();
    if (e instanceof StackOverflowError) return "StackOverflowError: recursion too deep (or infinite)";
    if (e instanceof OutOfMemoryError) return "OutOfMemoryError: the 512 MB heap is full";
    StringBuilder sb = new StringBuilder(name);
    if (e.getMessage() != null) sb.append(": ").append(e.getMessage());
    for (StackTraceElement f : e.getStackTrace()) {
      if (f.getClassName().equals("Main")) break;
      sb.append("\n    at ").append(f.getClassName()).append('.').append(f.getMethodName())
        .append(f.getLineNumber() > 0 ? " (line " + f.getLineNumber() + ")" : "");
    }
    return sb.toString(); }

  public static void main(String[] args) throws Exception {
    Thread t = new Thread(null, () -> { try { run(); } catch (Throwable e) { e.printStackTrace(); System.exit(3); } },
                          "main", 512L << 20);
    t.start(); t.join();
    System.out.flush();
  }
  static void run() throws Exception {
    PrintStream real = new PrintStream(new FileOutputStream(FileDescriptor.out), true, "UTF-8");
    String T0 = tok(); if (T0.isEmpty()) return; int T = Integer.parseInt(T0);
    for (int fpCase = 0; fpCase < T; fpCase++) {
@@READ@@
      ByteArrayOutputStream buf = new ByteArrayOutputStream();
      PrintStream mine = new PrintStream(buf, true, "UTF-8");
      System.setOut(mine);
      Object r = null; String err = null;
      long t0 = System.nanoTime();
      try { r = @@CALL@@; } catch (Throwable e) { err = describe(e); }
      double ms = (System.nanoTime() - t0) / 1e6;
      mine.flush(); System.setOut(real);
      StringBuilder line = new StringBuilder("{\"ms\":").append(ms).append(",\"stdout\":");
      String printed = buf.toString("UTF-8"); if (printed.length() > 20000) printed = printed.substring(0, 20000);
      js(line, printed);
      if (err == null) { StringBuilder res = new StringBuilder();
        try { wr(res, r); line.append(",\"got\":").append(res); }
        catch (Throwable e) { line.append(",\"error\":"); js(line, "could not read the result: " + e); } }
      else { line.append(",\"error\":"); js(line, err); }
      line.append('}');
      real.print("\n#---CASE:@@NONCE@@:" + fpCase + "---" + line + "\n");
      real.flush();
    }
  }
}
"""


def _reader(t: str, defs: dict) -> str:
    """A Java expression that reads one value of type t from the token stream."""
    t = t.strip()
    simple = {"int": "nI()", "Integer": "nI()", "long": "nL()", "Long": "nL()",
              "double": "nD()", "Double": "nD()", "float": "(float) nD()", "Float": "(float) nD()",
              "boolean": "nB()", "Boolean": "nB()", "char": "nC()", "Character": "nC()",
              "String": "nS()", "TreeNode": "nTree()", "ListNode": "nList()"}
    if t in simple:
        return simple[t]
    if t in defs:
        return defs[t][0] + "()"
    name = "r%d" % (len(defs) + 1)
    defs[t] = (name, None)                    # reserve before recursing
    if t.endswith("[]"):
        el = t[:-2]
        base = t.rstrip("[]")
        dims = (len(t) - len(base)) // 2
        alloc = "new %s[n]%s" % (base, "[]" * (dims - 1))
        body = ("  static %s %s() { int n = nI(); %s a = %s; for (int i = 0; i < n; i++) a[i] = %s; return a; }"
                % (t, name, t, alloc, _reader(el, defs)))
    else:
        el = re.fullmatch(r"List<(.+)>", t).group(1)
        body = ("  static %s %s() { int n = nI(); %s a = new ArrayList<>(); for (int i = 0; i < n; i++) a.add(%s); return a; }"
                % (t, name, t, _reader(el, defs)))
    defs[t] = (name, body)
    return name + "()"


_CLASS_RE = re.compile(r"^(?!\s*//).*\bclass\s+(\w+)", re.M)


def _defines(code: str, cls: str) -> bool:
    return any(m.group(1) == cls for m in _CLASS_RE.finditer(code))


def nodes_for(code: str) -> str:
    """ListNode/TreeNode, minus any the user defined themselves."""
    out = NODES
    if _defines(code, "ListNode"):
        out = re.sub(r"class ListNode \{.*?\} \}\n", "", out, flags=re.S)
    if _defines(code, "TreeNode"):
        out = re.sub(r"class TreeNode \{.*?\} \}\n", "", out, flags=re.S)
    return out


def files(code: str, detail: dict, nonce: str) -> dict:
    """{filename: source} for one judged run."""
    fname, params, _ = signature(detail)
    defs: dict = {}
    reads = []
    for n, (_, t) in enumerate(params):
        reads.append("      %s fpA%d = %s;" % (java_type(t), n, _reader(java_type(t), defs)))
    args = ", ".join("fpA%d" % n for n in range(len(params)))
    readers = "\n".join(body for _, body in defs.values() if body)
    main = (HARNESS.replace("@@READERS@@", readers)
                   .replace("@@READ@@", "\n".join(reads))
                   .replace("@@CALL@@", "new Solution().%s(%s)" % (fname, args))
                   .replace("@@NONCE@@", nonce))
    return {"Solution.java": IMPORTS + code, "Main.java": main, "Nodes.java": nodes_for(code)}


def script_files(code: str) -> tuple[dict, str] | tuple[None, str]:
    """Run code: the editor as a program with its own main. Returns
    ({filename: source}, main class) or (None, why)."""
    m = re.search(r"\bclass\s+(\w+)[^{]*\{(?:(?!\bclass\s).)*?\bstatic\s+void\s+main\s*\(", code, re.S)
    if not m:
        return None, ("Run code compiles your editor as a program, so it needs a main method. "
                      "Add one that calls your code and prints, e.g.\n\n"
                      "public static void main(String[] args) {\n"
                      "    System.out.println(new Solution().solve(new int[]{1, 2, 3}));\n}")
    main_cls = m.group(1)
    pub = re.search(r"\bpublic\s+(?:final\s+|abstract\s+)*class\s+(\w+)", code)
    fname = (pub.group(1) if pub else main_cls) + ".java"
    return {fname: IMPORTS + code, "Nodes.java": nodes_for(code)}, main_cls


def decode(value, t: str):
    return cpp.decode(value, t)
