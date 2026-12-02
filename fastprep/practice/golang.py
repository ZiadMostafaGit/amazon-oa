"""Go support, LeetCode style: you write a top-level `func name(...)`.

No `package` line and no imports are needed, as on LeetCode: the runner adds
`package main`, imports the standard packages you use (goimports style) and
blanks the ones you import but no longer use, so a leftover "fmt" is not a
compile error. All of that goes on your line 1, so every line number the
compiler reports is yours. `TreeNode` and `ListNode` come from the runner
(Val/Left/Right and Val/Next, as on LeetCode) unless you define them.

Values travel in the same token stream as C++ (cpp.encode_case). The harness is
in the same package as your code, so its names all start with `fpz`; like
Rust, it prints a START marker before each call, and whatever you print between
it and the case's result line is that case's output.

Compiling never touches a build cache: the image precompiles the standard
library into read-only archives (FP_GO_IMPORTCFG), and the runner calls the
compiler and linker directly against them.
"""

from __future__ import annotations

import re

import cpp

SCALAR = {
    "int": "int", "Integer": "int", "long": "int", "Long": "int",
    "double": "float64", "Double": "float64", "float": "float64", "Float": "float64",
    "boolean": "bool", "Boolean": "bool", "char": "byte", "Character": "byte",
    "String": "string", "TreeNode": "*TreeNode", "ListNode": "*ListNode",
}
READ = {
    "int": "fpzInt()", "float64": "fpzF64()", "bool": "fpzBool()", "byte": "fpzByte()",
    "string": "fpzStr()", "*TreeNode": "fpzTree()", "*ListNode": "fpzList()",
}
DEFAULT_RETURN = {"int": "0", "float64": "0", "bool": "false", "byte": "0", "string": '""'}

KEYWORDS = {"break", "case", "chan", "const", "continue", "default", "defer", "else",
            "fallthrough", "for", "func", "go", "goto", "if", "import", "interface", "map",
            "package", "range", "return", "select", "struct", "switch", "type", "var"}
# a parameter named like these would hide the builtin inside your function
PREDECLARED = {"append", "cap", "clear", "close", "complex", "copy", "delete", "imag", "len",
               "make", "max", "min", "new", "panic", "print", "println", "real", "recover",
               "bool", "byte", "rune", "int", "string", "error", "any", "true", "false", "nil",
               "iota", "float64", "int64", "uint", "uint64"}

# Standard packages imported for you when your code uses them (goimports'
# job on LeetCode), each with a reference that keeps the import "used".
AUTO = {
    "fmt": ("fmt", "fmt.Sprint"), "sort": ("sort", "sort.Ints"),
    "strings": ("strings", "strings.Contains"), "strconv": ("strconv", "strconv.Itoa"),
    "math": ("math", "math.Abs"), "bits": ("math/bits", "bits.OnesCount"),
    "rand": ("math/rand", "rand.Intn"), "big": ("math/big", "big.NewInt"),
    "heap": ("container/heap", "heap.Init"), "list": ("container/list", "list.New"),
    "ring": ("container/ring", "ring.New"), "sync": ("sync", "sync.OnceFunc"),
    "atomic": ("sync/atomic", "atomic.AddInt64"), "time": ("time", "time.Now"),
    "unicode": ("unicode", "unicode.IsLetter"), "utf8": ("unicode/utf8", "utf8.RuneLen"),
    "bytes": ("bytes", "bytes.Equal"), "bufio": ("bufio", "bufio.NewReader"),
    "os": ("os", "os.Exit"), "errors": ("errors", "errors.New"),
    "slices": ("slices", "slices.Equal[[]int]"), "maps": ("maps", "maps.Clone[map[int]int]"),
    "cmp": ("cmp", "cmp.Compare[int]"), "regexp": ("regexp", "regexp.MustCompile"),
    "context": ("context", "context.Background"), "reflect": ("reflect", "reflect.TypeOf"),
    "runtime": ("runtime", "runtime.Gosched"),
}

NODES = """package main

type TreeNode struct {
	Val   int
	Left  *TreeNode
	Right *TreeNode
}

type ListNode struct {
	Val  int
	Next *ListNode
}
"""


def go_type(t: str) -> str:
    t = (t or "").strip()
    if t in SCALAR:
        return SCALAR[t]
    if t.endswith("[]"):
        return "[]" + go_type(t[:-2])
    m = re.fullmatch(r"List<(.+)>", t)
    if m:
        return "[]" + go_type(m.group(1))
    raise ValueError("no Go type for %r" % t)


def read_expr(t: str) -> str:
    g = go_type(t)
    if g in READ:
        return READ[g]
    inner = t[:-2] if t.strip().endswith("[]") else re.fullmatch(r"\s*List<(.+)>\s*", t).group(1)
    return "fpzVec(func() %s { return %s })" % (go_type(inner), read_expr(inner))


def ident(name: str) -> str:
    return name + "_" if name in KEYWORDS or name in PREDECLARED else name


def func_name(name: str) -> str:
    name = re.sub(r"\W", "_", name or "solve") or "solve"
    return name + "_" if name in KEYWORDS or name in ("main", "init") else name


def supported(detail: dict) -> bool:
    ex = (detail.get("examples") or [None])[0]
    if not ex or detail.get("practiceFormat") == "tabular":
        return False
    try:
        for i in ex.get("inputText") or []:
            go_type(i.get("inputType"))
        go_type(ex.get("outputType"))
    except ValueError:
        return False
    return True


def signature(detail: dict) -> tuple[str, list, str]:
    fname, params, out = cpp.signature(detail)
    return func_name(fname), [(ident(n), t) for n, t in params], out


def starter(detail: dict) -> str:
    fname, params, out = signature(detail)
    ret = go_type(out)
    uses = " ".join(go_type(t) for _, t in params) + " " + ret
    lines = []
    if "TreeNode" in uses:
        lines += ["/**", " * Definition for a binary tree node (provided by the runner).",
                  " * type TreeNode struct {", " *     Val int", " *     Left *TreeNode",
                  " *     Right *TreeNode", " * }", " */"]
    if "ListNode" in uses:
        lines += ["/**", " * Definition for singly-linked list (provided by the runner).",
                  " * type ListNode struct {", " *     Val int", " *     Next *ListNode", " * }", " */"]
    lines += ["func %s(%s) %s {" % (fname, ", ".join("%s %s" % (n, go_type(t)) for n, t in params), ret),
              "    // write your code here",
              "    return %s" % DEFAULT_RETURN.get(ret, "nil"),
              "}", ""]
    return "\n".join(lines)


# --------------------------------------------------------------------------
# your file: package clause, imports, line numbers kept
# --------------------------------------------------------------------------
def mask(code: str) -> str:
    """The code with comments and string/rune literals blanked (same length)."""
    out, i, n = list(code), 0, len(code)
    while i < n:
        c = code[i]
        if code.startswith("//", i):
            j = code.find("\n", i)
            j = n if j < 0 else j
        elif code.startswith("/*", i):
            j = code.find("*/", i + 2)
            j = n if j < 0 else j + 2
        elif c in "\"'":
            j = i + 1
            while j < n and code[j] != c and code[j] != "\n":
                j += 2 if code[j] == "\\" else 1
            j = min(j + 1, n)
        elif c == "`":
            j = code.find("`", i + 1)
            j = n if j < 0 else j + 1
        else:
            i += 1
            continue
        for k in range(i, j):
            if out[k] != "\n":
                out[k] = " "
        i = j
    return "".join(out)


_IMPORT_ONE = re.compile(r'\bimport\s+(?:([\w.]+)\s+)?"([^"\n]+)"')
_IMPORT_GROUP = re.compile(r"\bimport\s*\(([^)]*)\)", re.S)
_SPEC = re.compile(r'(?m)^[ \t]*(?:([\w.]+)[ \t]+)?"([^"\n]+)"')


def _pkg_name(path: str) -> str:
    parts = path.split("/")
    if len(parts) > 1 and re.fullmatch(r"v\d+", parts[-1]):
        return parts[-2]
    return parts[-1]


def prepare(code: str, judge: bool = True) -> tuple[str, int, list]:
    """(the file the compiler sees, columns added to line 1, auto-imported paths)."""
    code = code.replace("\r\n", "\n")
    bare = mask(code)
    edits = []                                   # (start, end, text), applied right to left

    imports = []                                 # (alias, path, offset of the opening quote)
    for m in _IMPORT_ONE.finditer(code):
        if bare[m.start()] == "i":               # the keyword, not something in a comment
            imports.append((m.group(1), m.group(2), m.start(2) - 1))
    for m in _IMPORT_GROUP.finditer(code):
        if bare[m.start()] != "i":
            continue
        for s in _SPEC.finditer(m.group(1)):
            imports.append((s.group(1), s.group(2), m.start(1) + s.start(2) - 1))
    import_spans = [(m.start(), m.end()) for m in list(_IMPORT_GROUP.finditer(code)) +
                    list(_IMPORT_ONE.finditer(code)) if bare[m.start()] == "i"]

    def outside_imports(text):
        keep = list(text)
        for a, b in import_spans:
            for k in range(a, b):
                if keep[k] != "\n":
                    keep[k] = " "
        return "".join(keep)

    body = outside_imports(bare)
    used = set(re.findall(r"(?<![\w.])([A-Za-z_]\w*)\s*\.", body))
    top = set(re.findall(r"(?m)^(?:func|type|var|const)\s+([A-Za-z_]\w*)", bare))

    # imports you no longer use become blank imports instead of compile errors
    for alias, path, q in imports:
        if alias is None and _pkg_name(path) not in used:
            edits.append((q, q, "_ "))
    have_paths = {p for _, p, _ in imports}
    have_names = {(a or _pkg_name(p)) for a, p, _ in imports}

    autos = [path for name, (path, _) in sorted(AUTO.items())
             if name in used and path not in have_paths and name not in have_names and name not in top]

    if judge:                                    # the runner's main is the program's main
        m = re.search(r"(?m)^func\s+main\s*\(", bare)
        if m:
            edits.append((m.start(), m.start() + len("func main"), "func fpzUserMain"))

    pkg = re.match(r"\s*package\s+(\w+)", bare)
    imp = ("import (%s); " % "; ".join('"%s"' % p for p in autos)) if autos else ""
    shift = 0
    if pkg:
        if pkg.group(1) != "main":
            edits.append((pkg.start(1), pkg.end(1), "main"))
        if imp:
            edits.append((pkg.end(), pkg.end(), "; " + imp.rstrip()))
        head = ""
    else:
        head = "package main; " + imp
        shift = len(head)
    for a, b, text in sorted(edits, key=lambda e: e[0], reverse=True):
        code = code[:a] + text + code[b:]
    refs = {path: ref for _, (path, ref) in AUTO.items()}
    tail = "".join("\nvar _ = %s" % refs[p] for p in autos)
    return head + code + "\n" + tail + "\n", shift, autos


def clean_errors(text: str, code: str) -> str:
    """Compiler messages with line-1 columns as you see them in the editor."""
    shift = prepare(code)[1]
    if not shift:
        return text
    return re.sub(r"(?m)^(solution\.go:1:)(\d+)", lambda m: "%s%d" % (m.group(1), max(1, int(m.group(2)) - shift)),
                  text)


def _defines(code: str, name: str) -> bool:
    return bool(re.search(r"(?m)^\s*type\s+%s\b" % name, mask(code)))


def _nodes(code: str) -> str | None:
    """nodes.go, minus whichever node type you define yourself."""
    keep = NODES
    for name in ("TreeNode", "ListNode"):
        if _defines(code, name):
            keep = re.sub(r"type %s struct \{.*?\n\}\n" % name, "", keep, flags=re.S)
    return keep


HARNESS = r"""package main

import (
	"fmt"
	"io"
	"math"
	"os"
	"reflect"
	"runtime/debug"
	"strconv"
	"time"
)

var fpzBuf []byte
var fpzPos int

func fpzSpace(c byte) bool { return c == ' ' || c == '\n' || c == '\t' || c == '\r' }

func fpzTok() string {
	for fpzPos < len(fpzBuf) && fpzSpace(fpzBuf[fpzPos]) {
		fpzPos++
	}
	s := fpzPos
	for fpzPos < len(fpzBuf) && !fpzSpace(fpzBuf[fpzPos]) {
		fpzPos++
	}
	return string(fpzBuf[s:fpzPos])
}

func fpzInt() int     { v, _ := strconv.ParseInt(fpzTok(), 10, 64); return int(v) }
func fpzF64() float64 { v, _ := strconv.ParseFloat(fpzTok(), 64); return v }
func fpzBool() bool   { return fpzTok() != "0" }
func fpzByte() byte   { return byte(fpzInt()) }

func fpzStr() string {
	n := fpzInt()
	fpzPos++
	s := min(fpzPos, len(fpzBuf))
	e := min(s+n, len(fpzBuf))
	fpzPos = e
	return string(fpzBuf[s:e])
}

func fpzVec[T any](f func() T) []T {
	out := make([]T, fpzInt())
	for i := range out {
		out[i] = f()
	}
	return out
}

func fpzTree() *TreeNode {
	n := fpzInt()
	nodes := make([]*TreeNode, n)
	for i := range nodes {
		if s := fpzTok(); s != "#" {
			v, _ := strconv.Atoi(s)
			nodes[i] = &TreeNode{Val: v}
		}
	}
	k := 1
	for j := 0; j < n && k < n; j++ {
		if nodes[j] != nil {
			nodes[j].Left = nodes[k]
			k++
			if k < n {
				nodes[j].Right = nodes[k]
				k++
			}
		}
	}
	if n == 0 {
		return nil
	}
	return nodes[0]
}

func fpzList() *ListNode {
	vals := fpzVec(fpzInt)
	var head *ListNode
	for i := len(vals) - 1; i >= 0; i-- {
		head = &ListNode{Val: vals[i], Next: head}
	}
	return head
}

func fpzJS(b []byte, s string) []byte {
	b = append(b, '"')
	for _, r := range s {
		switch {
		case r == '"':
			b = append(b, '\\', '"')
		case r == '\\':
			b = append(b, '\\', '\\')
		case r == '\n':
			b = append(b, '\\', 'n')
		case r == '\r':
			b = append(b, '\\', 'r')
		case r == '\t':
			b = append(b, '\\', 't')
		case r < 0x20:
			b = append(b, fmt.Sprintf("\\u%04x", r)...)
		default:
			b = append(b, string(r)...)
		}
	}
	return append(b, '"')
}

func fpzNum(b []byte, x float64) []byte {
	if math.IsInf(x, 0) || math.IsNaN(x) {
		return fpzJS(b, strconv.FormatFloat(x, 'g', -1, 64))
	}
	return strconv.AppendFloat(b, x, 'g', -1, 64)
}

func fpzW(b []byte, v any) []byte {
	switch x := v.(type) {
	case nil:
		return append(b, "null"...)
	case *TreeNode:
		q, out := []*TreeNode{x}, []string{}
		for j := 0; j < len(q) && len(q) < 400000; j++ {
			if q[j] == nil {
				out = append(out, "null")
			} else {
				out = append(out, strconv.Itoa(q[j].Val))
				q = append(q, q[j].Left, q[j].Right)
			}
		}
		for len(out) > 0 && out[len(out)-1] == "null" {
			out = out[:len(out)-1]
		}
		b = append(b, '[')
		for i, s := range out {
			if i > 0 {
				b = append(b, ',')
			}
			b = append(b, s...)
		}
		return append(b, ']')
	case *ListNode:
		b = append(b, '[')
		for k := 0; x != nil && k <= 200000; k++ {
			if k > 0 {
				b = append(b, ',')
			}
			b = strconv.AppendInt(b, int64(x.Val), 10)
			x = x.Next
		}
		return append(b, ']')
	case byte:
		return fpzJS(b, string(rune(x)))
	case rune:
		return fpzJS(b, string(x))
	case string:
		return fpzJS(b, x)
	case bool:
		return strconv.AppendBool(b, x)
	case float64:
		return fpzNum(b, x)
	case float32:
		return fpzNum(b, float64(x))
	}
	rv := reflect.ValueOf(v)
	switch rv.Kind() {
	case reflect.Int, reflect.Int8, reflect.Int16, reflect.Int32, reflect.Int64:
		return strconv.AppendInt(b, rv.Int(), 10)
	case reflect.Uint, reflect.Uint8, reflect.Uint16, reflect.Uint32, reflect.Uint64, reflect.Uintptr:
		return strconv.AppendUint(b, rv.Uint(), 10)
	case reflect.Float32, reflect.Float64:
		return fpzNum(b, rv.Float())
	case reflect.String:
		return fpzJS(b, rv.String())
	case reflect.Bool:
		return strconv.AppendBool(b, rv.Bool())
	case reflect.Slice, reflect.Array:
		b = append(b, '[')
		for i := 0; i < rv.Len(); i++ {
			if i > 0 {
				b = append(b, ',')
			}
			b = fpzW(b, rv.Index(i).Interface())
		}
		return append(b, ']')
	case reflect.Pointer, reflect.Interface:
		if rv.IsNil() {
			return append(b, "null"...)
		}
		return fpzW(b, rv.Elem().Interface())
	}
	return fpzJS(b, fmt.Sprint(v))
}

func main() {
	debug.SetMaxStack(256 << 20)
	fpzBuf, _ = io.ReadAll(os.Stdin)
	t0 := fpzTok()
	if t0 == "" {
		return
	}
	t, _ := strconv.Atoi(t0)
	for fpzCase := 0; fpzCase < t; fpzCase++ {
@@READ@@
		os.Stdout.WriteString("\n#---START:@@NONCE@@:" + strconv.Itoa(fpzCase) + "---\n")
		var fpzRes any
		fpzErr := ""
		fpzSt := time.Now()
		func() {
			defer func() {
				if r := recover(); r != nil {
					fpzErr = "panic: " + fmt.Sprint(r)
				}
			}()
			fpzRes = @@CALL@@
		}()
		ms := float64(time.Since(fpzSt).Nanoseconds()) / 1e6
		line := strconv.AppendFloat([]byte(`{"ms":`), ms, 'f', -1, 64)
		if fpzErr != "" {
			line = fpzJS(append(line, `,"error":`...), fpzErr)
		} else {
			line = fpzW(append(line, `,"got":`...), fpzRes)
		}
		os.Stdout.WriteString("\n#---CASE:@@NONCE@@:" + strconv.Itoa(fpzCase) + "---" + string(line) + "}\n")
	}
}
"""


def files(code: str, detail: dict, nonce: str) -> dict:
    fname, params, _ = signature(detail)
    reads = ["\t\tfpzA%d := %s" % (n, read_expr(t)) for n, (_, t) in enumerate(params)]
    args = ", ".join("fpzA%d" % n for n in range(len(params)))
    harness = (HARNESS.replace("@@READ@@", "\n".join(reads))
                      .replace("@@CALL@@", "%s(%s)" % (fname, args))
                      .replace("@@NONCE@@", nonce))
    return {"main.go": harness, "nodes.go": _nodes(code), "solution.go": prepare(code)[0]}


def script_files(code: str):
    if not re.search(r"(?m)^func\s+main\s*\(", mask(code)):
        return None, ("Run code compiles your editor as a program, so it needs a func main(). "
                      "Add one that calls your code and prints, e.g.\n\n"
                      "func main() {\n    fmt.Println(solve([]int{1, 2, 3}))\n}")
    return {"nodes.go": _nodes(code), "solution.go": prepare(code, judge=False)[0]}, None


def decode(value, t: str):
    return cpp.decode(value, t)
