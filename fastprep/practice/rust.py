"""Rust support, LeetCode style: you write `impl Solution { pub fn ... }`.

`struct Solution;`, `TreeNode` (Option<Rc<RefCell<TreeNode>>>) and `ListNode`
(Option<Box<ListNode>>) come from the runner, defined exactly as on LeetCode.
Your code is solution.rs, pulled into the crate root with include!, so your own
`use` lines work and every line number rustc reports is yours. The harness
lives in its own module, so nothing it imports can clash with yours.

Values travel in the same token stream as C++ (cpp.encode_case). Since Rust's
stdout cannot be swapped per case, the harness prints a START marker before
each call; whatever you print between it and the case's result line is that
case's output.
"""

from __future__ import annotations

import re

import cpp

SCALAR = {
    "int": "i32", "Integer": "i32", "long": "i64", "Long": "i64",
    "double": "f64", "Double": "f64", "float": "f32", "Float": "f32",
    "boolean": "bool", "Boolean": "bool", "char": "char", "Character": "char",
    "String": "String",
    "TreeNode": "Option<Rc<RefCell<TreeNode>>>", "ListNode": "Option<Box<ListNode>>",
}

DEFAULT_RETURN = {"i32": "0", "i64": "0", "f64": "0.0", "f32": "0.0", "bool": "false",
                  "char": "'a'", "String": "String::new()",
                  "Option<Rc<RefCell<TreeNode>>>": "None", "Option<Box<ListNode>>": "None"}


def rust_type(t: str) -> str:
    t = (t or "").strip()
    if t in SCALAR:
        return SCALAR[t]
    if t.endswith("[]"):
        return "Vec<%s>" % rust_type(t[:-2])
    m = re.fullmatch(r"List<(.+)>", t)
    if m:
        return "Vec<%s>" % rust_type(m.group(1))
    raise ValueError("no Rust type for %r" % t)


def snake(name: str) -> str:
    s = re.sub(r"(?<=[a-z0-9])([A-Z])", r"_\1", name or "")
    s = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1_\2", s)
    s = re.sub(r"\W", "_", s).lower()
    if not s or s[0].isdigit():
        s = "_" + s
    if s in {"type", "match", "fn", "let", "loop", "move", "ref", "self", "mod", "impl", "use",
             "where", "struct", "enum", "trait", "box", "in", "as", "crate", "super", "dyn"}:
        s += "_"
    return s


def supported(detail: dict) -> bool:
    ex = (detail.get("examples") or [None])[0]
    if not ex or detail.get("practiceFormat") == "tabular":
        return False
    try:
        for i in ex.get("inputText") or []:
            rust_type(i.get("inputType"))
        rust_type(ex.get("outputType"))
    except ValueError:
        return False
    return True


def signature(detail: dict) -> tuple[str, list, str]:
    fname, params, out = cpp.signature(detail)
    return snake(fname), [(snake(n), t) for n, t in params], out


def starter(detail: dict) -> str:
    fname, params, out = signature(detail)
    ret = rust_type(out)
    uses = " ".join(rust_type(t) for _, t in params) + " " + ret
    lines = []
    if "TreeNode" in uses:
        lines += ["// TreeNode is provided by the runner (as on LeetCode):",
                  "//   pub struct TreeNode { pub val: i32, pub left: Option<Rc<RefCell<TreeNode>>>,",
                  "//                         pub right: Option<Rc<RefCell<TreeNode>>> }",
                  "use std::rc::Rc;", "use std::cell::RefCell;", ""]
    if "ListNode" in uses:
        lines += ["// ListNode is provided by the runner (as on LeetCode):",
                  "//   pub struct ListNode { pub val: i32, pub next: Option<Box<ListNode>> }", ""]
    lines += ["impl Solution {",
              "    pub fn %s(%s) -> %s {" % (fname, ", ".join("%s: %s" % (n, rust_type(t))
                                                           for n, t in params), ret),
              "        // write your code here",
              "        %s" % DEFAULT_RETURN.get(ret, "vec![]"),
              "    }",
              "}", ""]
    return "\n".join(lines)


TREE = """#[derive(Debug, PartialEq, Eq)]
pub struct TreeNode {
  pub val: i32,
  pub left: Option<std::rc::Rc<std::cell::RefCell<TreeNode>>>,
  pub right: Option<std::rc::Rc<std::cell::RefCell<TreeNode>>>,
}
impl TreeNode {
  #[inline]
  pub fn new(val: i32) -> Self { TreeNode { val, left: None, right: None } }
}
"""
LIST = """#[derive(PartialEq, Eq, Clone, Debug)]
pub struct ListNode {
  pub val: i32,
  pub next: Option<Box<ListNode>>,
}
impl ListNode {
  #[inline]
  fn new(val: i32) -> Self { ListNode { next: None, val } }
}
"""


def _defines(code: str, item: str) -> bool:
    return bool(re.search(r"^[ \t]*(?:pub(?:\([^)]*\))?\s+)?struct\s+%s\b" % item, code, re.M))


def prelude(code: str) -> str:
    out = ["#![allow(dead_code, unused_imports, unused_macros, non_snake_case)]"]
    if not _defines(code, "TreeNode"):
        out.append(TREE)
    if not _defines(code, "ListNode"):
        out.append(LIST)
    if not _defines(code, "Solution"):
        out.append("pub struct Solution;")
    return "\n".join(out) + '\ninclude!("solution.rs");\n'


HARNESS = r"""
mod fp_harness {
  #![allow(dead_code, unused_imports, unused_mut, unused_variables, unused_parens)]
  use super::*;
  use std::io::{Read, Write};
  use std::cell::RefCell as FpCell;
  use std::rc::Rc as FpRc;

  pub struct Inp { b: Vec<u8>, p: usize }
  impl Inp {
    fn ws(&mut self) { while self.p < self.b.len() && self.b[self.p].is_ascii_whitespace() { self.p += 1; } }
    pub fn tok(&mut self) -> String {
      self.ws(); let s = self.p;
      while self.p < self.b.len() && !self.b[self.p].is_ascii_whitespace() { self.p += 1; }
      String::from_utf8_lossy(&self.b[s..self.p]).into_owned()
    }
    fn raw(&mut self, n: usize) -> String {
      self.p += 1; let s = self.p.min(self.b.len()); self.p = (s + n).min(self.b.len());
      String::from_utf8_lossy(&self.b[s..self.p]).into_owned()
    }
  }
  pub trait Rd: Sized { fn rd(i: &mut Inp) -> Self; }
  impl Rd for i32 { fn rd(i: &mut Inp) -> Self { i.tok().parse::<i64>().unwrap() as i32 } }
  impl Rd for i64 { fn rd(i: &mut Inp) -> Self { i.tok().parse::<i64>().unwrap() } }
  impl Rd for f64 { fn rd(i: &mut Inp) -> Self { i.tok().parse::<f64>().unwrap() } }
  impl Rd for f32 { fn rd(i: &mut Inp) -> Self { i.tok().parse::<f64>().unwrap() as f32 } }
  impl Rd for bool { fn rd(i: &mut Inp) -> Self { i.tok() != "0" } }
  impl Rd for char { fn rd(i: &mut Inp) -> Self { std::char::from_u32(i.tok().parse::<u32>().unwrap()).unwrap_or('\0') } }
  impl Rd for String { fn rd(i: &mut Inp) -> Self { let n: usize = i.tok().parse().unwrap(); i.raw(n) } }
  impl<T: Rd> Rd for Vec<T> {
    fn rd(i: &mut Inp) -> Self { let n: usize = i.tok().parse().unwrap(); (0..n).map(|_| T::rd(i)).collect() }
  }
  impl Rd for Option<FpRc<FpCell<TreeNode>>> {
    fn rd(i: &mut Inp) -> Self {
      let n: usize = i.tok().parse().unwrap();
      let v: Vec<Option<FpRc<FpCell<TreeNode>>>> = (0..n).map(|_| {
        let s = i.tok(); if s == "#" { None } else { Some(FpRc::new(FpCell::new(TreeNode::new(s.parse().unwrap())))) }
      }).collect();
      let mut k = 1;
      for j in 0..n {
        if k >= n { break; }
        if let Some(node) = &v[j] {
          if k < n { node.borrow_mut().left = v[k].clone(); k += 1; }
          if k < n { node.borrow_mut().right = v[k].clone(); k += 1; }
        }
      }
      if n == 0 { None } else { v[0].clone() }
    }
  }
  impl Rd for Option<Box<ListNode>> {
    fn rd(i: &mut Inp) -> Self {
      let n: usize = i.tok().parse().unwrap();
      let vals: Vec<i32> = (0..n).map(|_| i.tok().parse::<i64>().unwrap() as i32).collect();
      let mut head: Option<Box<ListNode>> = None;
      for &x in vals.iter().rev() { head = Some(Box::new(ListNode { val: x, next: head })); }
      head
    }
  }

  fn js(o: &mut String, s: &str) {
    o.push('"');
    for c in s.chars() {
      match c {
        '"' => o.push_str("\\\""), '\\' => o.push_str("\\\\"), '\n' => o.push_str("\\n"),
        '\r' => o.push_str("\\r"), '\t' => o.push_str("\\t"),
        c if (c as u32) < 0x20 => o.push_str(&format!("\\u{:04x}", c as u32)),
        c => o.push(c),
      }
    }
    o.push('"');
  }
  pub trait Wr { fn wr(&self, o: &mut String); }
  macro_rules! wr_int { ($($t:ty),*) => { $( impl Wr for $t { fn wr(&self, o: &mut String) { o.push_str(&self.to_string()); } } )* } }
  wr_int!(i8, i16, i32, i64, i128, isize, u8, u16, u32, u64, u128, usize);
  fn num(o: &mut String, x: f64) {
    if x.is_finite() { o.push_str(&format!("{:?}", x)); } else { o.push('"'); o.push_str(&x.to_string()); o.push('"'); }
  }
  impl Wr for f64 { fn wr(&self, o: &mut String) { num(o, *self) } }
  impl Wr for f32 { fn wr(&self, o: &mut String) { num(o, *self as f64) } }
  impl Wr for bool { fn wr(&self, o: &mut String) { o.push_str(if *self { "true" } else { "false" }) } }
  impl Wr for char { fn wr(&self, o: &mut String) { js(o, &self.to_string()) } }
  impl Wr for String { fn wr(&self, o: &mut String) { js(o, self) } }
  impl Wr for &str { fn wr(&self, o: &mut String) { js(o, self) } }
  impl<T: Wr> Wr for Vec<T> {
    fn wr(&self, o: &mut String) {
      o.push('['); for (k, x) in self.iter().enumerate() { if k > 0 { o.push(','); } x.wr(o); } o.push(']');
    }
  }
  impl<T: Wr> Wr for std::collections::VecDeque<T> {
    fn wr(&self, o: &mut String) {
      o.push('['); for (k, x) in self.iter().enumerate() { if k > 0 { o.push(','); } x.wr(o); } o.push(']');
    }
  }
  impl Wr for Option<FpRc<FpCell<TreeNode>>> {
    fn wr(&self, o: &mut String) {
      let mut q: Vec<Option<FpRc<FpCell<TreeNode>>>> = vec![self.clone()];
      let mut out: Vec<String> = Vec::new();
      let mut j = 0;
      while j < q.len() && q.len() < 400000 {
        match q[j].clone() {
          None => out.push("null".to_string()),
          Some(n) => { let b = n.borrow(); out.push(b.val.to_string()); q.push(b.left.clone()); q.push(b.right.clone()); }
        }
        j += 1;
      }
      while out.last().map(|s| s == "null").unwrap_or(false) { out.pop(); }
      o.push('['); o.push_str(&out.join(",")); o.push(']');
    }
  }
  impl Wr for Option<Box<ListNode>> {
    fn wr(&self, o: &mut String) {
      o.push('['); let mut cur = self; let mut first = true; let mut k = 0;
      while let Some(n) = cur { if k > 200000 { break; } if !first { o.push(','); } first = false; o.push_str(&n.val.to_string()); cur = &n.next; k += 1; }
      o.push(']');
    }
  }

  thread_local! { static LAST: std::cell::RefCell<String> = std::cell::RefCell::new(String::new()); }

  pub fn main() {
    let mut b = Vec::new();
    std::io::stdin().read_to_end(&mut b).unwrap();
    let mut inp = Inp { b, p: 0 };
    let t0 = inp.tok();
    if t0.is_empty() { return; }
    let t: usize = t0.parse().unwrap();
    std::panic::set_hook(Box::new(|info| {
      let msg = format!("{}", info);
      LAST.with(|l| *l.borrow_mut() = msg);
    }));
    for fp_case in 0..t {
@@READ@@
      print!("\n#---START:@@NONCE@@:{}---\n", fp_case);
      let _ = std::io::stdout().flush();
      let st = std::time::Instant::now();
      let r = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| @@CALL@@));
      let ms = st.elapsed().as_secs_f64() * 1000.0;
      let _ = std::io::stdout().flush();
      let mut line = format!("{{\"ms\":{:?}", ms);
      match r {
        Ok(v) => { let mut s = String::new(); v.wr(&mut s); line.push_str(",\"got\":"); line.push_str(&s); }
        Err(_) => {
          let m = LAST.with(|l| l.borrow().clone());
          line.push_str(",\"error\":");
          js(&mut line, &(if m.is_empty() { "panicked".to_string() } else { m }));
        }
      }
      line.push('}');
      print!("\n#---CASE:@@NONCE@@:{}---{}\n", fp_case, line);
      let _ = std::io::stdout().flush();
    }
  }
}
fn main() { fp_harness::main() }
"""


def files(code: str, detail: dict, nonce: str) -> dict:
    fname, params, _ = signature(detail)
    reads = ["      let fp_a%d: %s = Rd::rd(&mut inp);"
             % (n, rust_type(t).replace("Rc<RefCell<", "FpRc<FpCell<")) for n, (_, t) in enumerate(params)]
    args = ", ".join("fp_a%d" % n for n in range(len(params)))
    harness = (HARNESS.replace("@@READ@@", "\n".join(reads))
                      .replace("@@CALL@@", "Solution::%s(%s)" % (fname, args))
                      .replace("@@NONCE@@", nonce))
    return {"main.rs": prelude(code) + harness, "solution.rs": code}


def script_files(code: str):
    if not re.search(r"\bfn\s+main\s*\(", code):
        return None, ("Run code compiles your editor as a program, so it needs a fn main(). "
                      "Add one that calls your code and prints, e.g.\n\n"
                      "fn main() {\n    println!(\"{:?}\", Solution::solve(vec![1, 2, 3]));\n}")
    return {"main.rs": prelude(code), "solution.rs": code}, None


def decode(value, t: str):
    return cpp.decode(value, t)
