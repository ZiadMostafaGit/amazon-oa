/* rustcomplete.js — Rust completion that knows paths and types.
 *
 * After `::` it walks the std module tree (`std::` lists every module,
 * `std::collections::` its maps and sets, `HashMap::` the constructors,
 * `i32::` the consts and functions), and it works inside `use` lines,
 * braces included: `use std::collections::{HashMap, Hash|`.
 *
 * After `.` it works out the receiver's type from the buffer: fn params,
 * `let x: T`, `let x = HashMap::new()` / `vec![..]` / `s.chars().collect::<Vec<char>>()`,
 * `for (i, x) in v.iter().enumerate()`, `if let Some(n) = ..`, closure params of
 * iterator adapters. It then follows the chain (`v[i]`, `.unwrap()`, `.borrow()`,
 * `.get(&k)`, `.iter().map(..)`) and offers only that type's methods and fields.
 * Anywhere else it offers keywords, types, macros and every name in the buffer.
 */
'use strict';

window.RustComplete = (function () {
  /* ---- method tables ---------------------------------------------------
   * "name(args) -> Ret" is a method, "name: Type" a field. In Ret, T/K/V/E are
   * the receiver's type arguments, Self the receiver, OWNED is T without its
   * `&`, DEREF what T derefs to, CONCAT what `.concat()` of T-elements gives,
   * U the unsigned twin of an integer type. `?` means "not tracked".
   */
  function spec(s) {
    return s.split(';').map(x => x.trim()).filter(Boolean).map(x => {
      const m = x.match(/^(\w+)(\(([^)]*)\))?\s*(?:(->|:)\s*([\s\S]+))?$/);
      if (!m) throw new Error('rustcomplete: bad spec ' + x);
      return { name: m[1], args: m[2] !== undefined ? m[3] : null, ret: (m[5] || '').trim(), field: m[4] === ':' };
    });
  }

  const SLICE = spec(`len() -> usize; is_empty() -> bool; iter() -> Iter<&T>; iter_mut() -> Iter<&mut T>;
    into_iter() -> Iter<&T>; first() -> Option<&T>; last() -> Option<&T>; first_mut() -> Option<&mut T>;
    last_mut() -> Option<&mut T>; get(index) -> Option<&T>; get_mut(index) -> Option<&mut T>;
    contains(&x) -> bool; starts_with(prefix) -> bool; ends_with(suffix) -> bool;
    sort(); sort_unstable(); sort_by(compare); sort_by_key(f); sort_by_cached_key(f);
    sort_unstable_by(compare); sort_unstable_by_key(f); is_sorted() -> bool; is_sorted_by_key(f) -> bool;
    binary_search(&x) -> Result<usize, usize>; binary_search_by(f) -> Result<usize, usize>;
    binary_search_by_key(&b, f) -> Result<usize, usize>; partition_point(pred) -> usize;
    swap(a, b); reverse(); rotate_left(mid); rotate_right(k); fill(value); fill_with(f);
    windows(size) -> Iter<&[T]>; chunks(size) -> Iter<&[T]>; chunks_exact(size) -> Iter<&[T]>;
    rchunks(size) -> Iter<&[T]>; chunk_by(pred) -> Iter<&[T]>; split(pred) -> Iter<&[T]>;
    split_at(mid) -> (&[T], &[T]); split_at_mut(mid) -> (&mut [T], &mut [T]);
    split_first() -> Option<(&T, &[T])>; split_last() -> Option<(&T, &[T])>;
    concat() -> CONCAT; join(sep) -> CONCAT; to_vec() -> Vec<OWNED>; to_owned() -> Vec<OWNED>;
    repeat(n) -> Vec<OWNED>; copy_from_slice(src); clone_from_slice(src); swap_with_slice(other);
    select_nth_unstable(index); clone() -> Self`);
  const VEC = spec(`push(value); pop() -> Option<T>; pop_if(pred) -> Option<T>; insert(index, element);
    remove(index) -> T; swap_remove(index) -> T; truncate(len); clear(); extend(iter);
    extend_from_slice(other); append(&mut other); retain(f); retain_mut(f); dedup(); dedup_by_key(key);
    dedup_by(same_bucket); drain(range) -> Iter<T>; resize(new_len, value); resize_with(new_len, f);
    split_off(at) -> Vec<T>; capacity() -> usize; reserve(additional); shrink_to_fit();
    into_iter() -> Iter<T>; as_slice() -> &[T]; as_mut_slice() -> &mut [T]; into_boxed_slice() -> Box<[T]>`);
  const STR = spec(`len() -> usize; is_empty() -> bool; chars() -> Iter<char>; bytes() -> Iter<u8>;
    char_indices() -> Iter<(usize, char)>; as_bytes() -> &[u8]; split(pat) -> Iter<&str>;
    split_whitespace() -> Iter<&str>; split_ascii_whitespace() -> Iter<&str>; splitn(n, pat) -> Iter<&str>;
    rsplit(pat) -> Iter<&str>; rsplitn(n, pat) -> Iter<&str>; split_terminator(pat) -> Iter<&str>;
    split_inclusive(pat) -> Iter<&str>; split_once(delimiter) -> Option<(&str, &str)>;
    rsplit_once(delimiter) -> Option<(&str, &str)>; split_at(mid) -> (&str, &str); lines() -> Iter<&str>;
    trim() -> &str; trim_start() -> &str; trim_end() -> &str; trim_matches(pat) -> &str;
    trim_start_matches(pat) -> &str; trim_end_matches(pat) -> &str; strip_prefix(prefix) -> Option<&str>;
    strip_suffix(suffix) -> Option<&str>; starts_with(pat) -> bool; ends_with(pat) -> bool;
    contains(pat) -> bool; find(pat) -> Option<usize>; rfind(pat) -> Option<usize>;
    matches(pat) -> Iter<&str>; match_indices(pat) -> Iter<(usize, &str)>; replace(from, to) -> String;
    replacen(pat, to, count) -> String; to_uppercase() -> String; to_lowercase() -> String;
    to_ascii_uppercase() -> String; to_ascii_lowercase() -> String; make_ascii_uppercase();
    make_ascii_lowercase(); eq_ignore_ascii_case(other) -> bool; is_ascii() -> bool;
    is_char_boundary(index) -> bool; parse() -> Result<?, ?>; repeat(n) -> String; to_string() -> String;
    to_owned() -> String; get(range) -> Option<&str>; encode_utf16() -> Iter<u16>; cmp(&other) -> Ordering`);
  const STRING = spec(`push(ch); push_str(string); pop() -> Option<char>; insert(idx, ch);
    insert_str(idx, string); remove(idx) -> char; truncate(new_len); clear(); as_str() -> &str;
    as_mut_str() -> &mut str; capacity() -> usize; reserve(additional); shrink_to_fit(); retain(f);
    drain(range) -> Iter<char>; split_off(at) -> String; into_bytes() -> Vec<u8>; extend(iter);
    replace_range(range, replace_with); clone() -> String`);
  const MAP = spec(`insert(k, v) -> Option<V>; get(&k) -> Option<&V>; get_mut(&k) -> Option<&mut V>;
    get_key_value(&k) -> Option<(&K, &V)>; contains_key(&k) -> bool; remove(&k) -> Option<V>;
    remove_entry(&k) -> Option<(K, V)>; entry(key) -> Entry<K, V>; keys() -> Iter<&K>; values() -> Iter<&V>;
    values_mut() -> Iter<&mut V>; into_keys() -> Iter<K>; into_values() -> Iter<V>;
    iter() -> Iter<(&K, &V)>; iter_mut() -> Iter<(&K, &mut V)>; into_iter() -> Iter<(K, V)>;
    len() -> usize; is_empty() -> bool; clear(); retain(f); extend(iter); clone() -> Self`);
  const HASHMAP = spec(`drain() -> Iter<(K, V)>; capacity() -> usize; reserve(additional); shrink_to_fit()`);
  const BTREEMAP = spec(`range(range) -> Iter<(&K, &V)>; range_mut(range) -> Iter<(&K, &mut V)>;
    first_key_value() -> Option<(&K, &V)>; last_key_value() -> Option<(&K, &V)>;
    pop_first() -> Option<(K, V)>; pop_last() -> Option<(K, V)>;
    first_entry() -> Option<OccupiedEntry<K, V>>; last_entry() -> Option<OccupiedEntry<K, V>>;
    split_off(&key) -> Self; append(&mut other)`);
  const SET = spec(`insert(value) -> bool; contains(&value) -> bool; remove(&value) -> bool;
    take(&value) -> Option<T>; get(&value) -> Option<&T>; replace(value) -> Option<T>; len() -> usize;
    is_empty() -> bool; clear(); iter() -> Iter<&T>; into_iter() -> Iter<T>; retain(f); extend(iter);
    union(&other) -> Iter<&T>; intersection(&other) -> Iter<&T>; difference(&other) -> Iter<&T>;
    symmetric_difference(&other) -> Iter<&T>; is_subset(&other) -> bool; is_superset(&other) -> bool;
    is_disjoint(&other) -> bool; clone() -> Self`);
  const HASHSET = spec(`drain() -> Iter<T>; capacity() -> usize; reserve(additional); shrink_to_fit()`);
  const BTREESET = spec(`range(range) -> Iter<&T>; first() -> Option<&T>; last() -> Option<&T>;
    pop_first() -> Option<T>; pop_last() -> Option<T>; split_off(&value) -> Self; append(&mut other)`);
  const ENTRY = spec(`or_insert(default) -> &mut V; or_insert_with(default) -> &mut V;
    or_insert_with_key(default) -> &mut V; or_default() -> &mut V; and_modify(f) -> Entry<K, V>;
    key() -> &K; insert_entry(value) -> OccupiedEntry<K, V>`);
  const OCCUPIED = spec(`get() -> &V; get_mut() -> &mut V; into_mut() -> &mut V; insert(value) -> V;
    remove() -> V; remove_entry() -> (K, V); key() -> &K`);
  const VACANT = spec(`insert(value) -> &mut V; key() -> &K; into_key() -> K`);
  const DEQUE = spec(`push_back(value); push_front(value); pop_back() -> Option<T>; pop_front() -> Option<T>;
    front() -> Option<&T>; back() -> Option<&T>; front_mut() -> Option<&mut T>; back_mut() -> Option<&mut T>;
    get(index) -> Option<&T>; get_mut(index) -> Option<&mut T>; len() -> usize; is_empty() -> bool; clear();
    iter() -> Iter<&T>; iter_mut() -> Iter<&mut T>; into_iter() -> Iter<T>; contains(&x) -> bool;
    insert(index, value); remove(index) -> Option<T>; swap(i, j); truncate(len); extend(iter);
    append(&mut other); retain(f); retain_mut(f); drain(range) -> Iter<T>; range(range) -> Iter<&T>;
    make_contiguous() -> &mut [T]; as_slices() -> (&[T], &[T]); rotate_left(n); rotate_right(n);
    resize(new_len, value); split_off(at) -> Self; swap_remove_back(index) -> Option<T>;
    swap_remove_front(index) -> Option<T>; binary_search(&x) -> Result<usize, usize>;
    partition_point(pred) -> usize; capacity() -> usize; reserve(additional); shrink_to_fit(); clone() -> Self`);
  const HEAP = spec(`push(item); pop() -> Option<T>; peek() -> Option<&T>; peek_mut() -> Option<PeekMut<T>>;
    len() -> usize; is_empty() -> bool; clear(); iter() -> Iter<&T>; into_iter() -> Iter<T>;
    into_vec() -> Vec<T>; into_sorted_vec() -> Vec<T>; as_slice() -> &[T]; drain() -> Iter<T>; extend(iter);
    append(&mut other); retain(f); capacity() -> usize; reserve(additional); shrink_to_fit(); clone() -> Self`);
  const LIST = spec(`push_back(elt); push_front(elt); pop_back() -> Option<T>; pop_front() -> Option<T>;
    front() -> Option<&T>; back() -> Option<&T>; front_mut() -> Option<&mut T>; back_mut() -> Option<&mut T>;
    len() -> usize; is_empty() -> bool; clear(); iter() -> Iter<&T>; iter_mut() -> Iter<&mut T>;
    into_iter() -> Iter<T>; contains(&x) -> bool; append(&mut other); split_off(at) -> Self; extend(iter);
    clone() -> Self`);
  const OPTION = spec(`is_some() -> bool; is_none() -> bool; is_some_and(f) -> bool; is_none_or(f) -> bool;
    unwrap() -> T; expect(msg) -> T; unwrap_or(default) -> T; unwrap_or_else(f) -> T;
    unwrap_or_default() -> T; map(f) -> Option<?>; map_or(default, f); map_or_else(default, f);
    and_then(f) -> Option<?>; and(optb) -> Option<?>; or(optb) -> Option<T>; or_else(f) -> Option<T>;
    xor(optb) -> Option<T>; filter(predicate) -> Option<T>; ok_or(err) -> Result<T, ?>;
    ok_or_else(err) -> Result<T, ?>; take() -> Option<T>; take_if(predicate) -> Option<T>;
    replace(value) -> Option<T>; insert(value) -> &mut T; get_or_insert(value) -> &mut T;
    get_or_insert_with(f) -> &mut T; as_ref() -> Option<&T>; as_mut() -> Option<&mut T>;
    as_deref() -> Option<&DEREF>; as_deref_mut() -> Option<&mut DEREF>; cloned() -> Option<OWNED>;
    copied() -> Option<OWNED>; iter() -> Iter<&T>; zip(other) -> Option<(T, ?)>; flatten() -> T;
    inspect(f) -> Option<T>; clone() -> Self`);
  const RESULT = spec(`is_ok() -> bool; is_err() -> bool; is_ok_and(f) -> bool; is_err_and(f) -> bool;
    ok() -> Option<T>; err() -> Option<E>; unwrap() -> T; expect(msg) -> T; unwrap_err() -> E;
    expect_err(msg) -> E; unwrap_or(default) -> T; unwrap_or_else(op) -> T; unwrap_or_default() -> T;
    map(op) -> Result<?, E>; map_err(op) -> Result<T, ?>; map_or(default, f); map_or_else(default, f);
    and_then(op) -> Result<?, E>; or_else(op) -> Result<T, ?>; as_ref() -> Result<&T, &E>;
    iter() -> Iter<&T>; cloned() -> Result<OWNED, E>; copied() -> Result<OWNED, E>; inspect(f) -> Self;
    inspect_err(f) -> Self`);
  const ITER = spec(`next() -> Option<T>; map(f) -> Iter<?>; filter(predicate) -> Iter<T>;
    filter_map(f) -> Iter<?>; flat_map(f) -> Iter<?>; flatten() -> Iter<?>; enumerate() -> Iter<(usize, T)>;
    zip(other) -> Iter<(T, ?)>; chain(other) -> Iter<T>; rev() -> Iter<T>; skip(n) -> Iter<T>;
    take(n) -> Iter<T>; skip_while(predicate) -> Iter<T>; take_while(predicate) -> Iter<T>;
    map_while(predicate) -> Iter<?>; step_by(step) -> Iter<T>; peekable() -> Peekable<T>;
    cloned() -> Iter<OWNED>; copied() -> Iter<OWNED>; cycle() -> Iter<T>; fuse() -> Iter<T>;
    inspect(f) -> Iter<T>; scan(initial_state, f) -> Iter<?>; by_ref() -> Iter<T>;
    fold(init, f); try_fold(init, f); reduce(f) -> Option<T>; sum() -> OWNED; product() -> OWNED;
    count() -> usize; last() -> Option<T>; nth(n) -> Option<T>; max() -> Option<T>; min() -> Option<T>;
    max_by_key(f) -> Option<T>; min_by_key(f) -> Option<T>; max_by(compare) -> Option<T>;
    min_by(compare) -> Option<T>; collect(); any(f) -> bool; all(f) -> bool; position(predicate) -> Option<usize>;
    rposition(predicate) -> Option<usize>; find(predicate) -> Option<T>; find_map(f) -> Option<?>;
    for_each(f); try_for_each(f); partition(f) -> (?, ?); unzip() -> (?, ?); is_sorted() -> bool;
    next_back() -> Option<T>; nth_back(n) -> Option<T>; rfind(predicate) -> Option<T>; rfold(init, f);
    len() -> usize; eq(other) -> bool; cmp(other) -> Ordering; lt(other) -> bool; size_hint() -> (usize, Option<usize>)`);
  const PEEKABLE = spec(`peek() -> Option<&T>; peek_mut() -> Option<&mut T>; next_if(func) -> Option<T>;
    next_if_eq(expected) -> Option<T>`);
  const RANGE = spec(`start: T; end: T; contains(&item) -> bool; is_empty() -> bool`);
  const RC = spec(`clone() -> Self`);
  const WEAK = spec(`upgrade() -> Option<Rc<T>>; clone() -> Self`);
  const REFCELL = spec(`borrow() -> Ref<T>; borrow_mut() -> RefMut<T>; try_borrow() -> Result<Ref<T>, ?>;
    try_borrow_mut() -> Result<RefMut<T>, ?>; replace(t) -> T; replace_with(f) -> T; take() -> T;
    swap(other); get_mut() -> &mut T; into_inner() -> T`);
  const CELL = spec(`get() -> T; set(val); replace(val) -> T; take() -> T; swap(other); get_mut() -> &mut T;
    into_inner() -> T`);
  const MUTEX = spec(`lock() -> Result<MutexGuard<T>, ?>; try_lock() -> Result<MutexGuard<T>, ?>;
    get_mut() -> Result<&mut T, ?>; into_inner() -> Result<T, ?>`);
  const CHAR = spec(`is_alphabetic() -> bool; is_alphanumeric() -> bool; is_numeric() -> bool;
    is_digit(radix) -> bool; is_whitespace() -> bool; is_lowercase() -> bool; is_uppercase() -> bool;
    is_control() -> bool; is_ascii() -> bool; is_ascii_alphabetic() -> bool; is_ascii_alphanumeric() -> bool;
    is_ascii_digit() -> bool; is_ascii_hexdigit() -> bool; is_ascii_lowercase() -> bool;
    is_ascii_uppercase() -> bool; is_ascii_punctuation() -> bool; is_ascii_whitespace() -> bool;
    is_ascii_graphic() -> bool; is_ascii_control() -> bool; to_digit(radix) -> Option<u32>;
    to_ascii_lowercase() -> char; to_ascii_uppercase() -> char; to_lowercase() -> Iter<char>;
    to_uppercase() -> Iter<char>; make_ascii_lowercase(); make_ascii_uppercase();
    eq_ignore_ascii_case(&other) -> bool; len_utf8() -> usize; len_utf16() -> usize;
    encode_utf8(dst) -> &mut str; to_string() -> String; cmp(&other) -> Ordering; clone() -> char`);
  const INT = spec(`min(other) -> T; max(other) -> T; clamp(min, max) -> T; pow(exp) -> T;
    abs_diff(other) -> U; checked_add(rhs) -> Option<T>; checked_sub(rhs) -> Option<T>;
    checked_mul(rhs) -> Option<T>; checked_div(rhs) -> Option<T>; checked_rem(rhs) -> Option<T>;
    checked_pow(exp) -> Option<T>; checked_neg() -> Option<T>; saturating_add(rhs) -> T;
    saturating_sub(rhs) -> T; saturating_mul(rhs) -> T; saturating_pow(exp) -> T; wrapping_add(rhs) -> T;
    wrapping_sub(rhs) -> T; wrapping_mul(rhs) -> T; wrapping_neg() -> T; wrapping_pow(exp) -> T;
    overflowing_add(rhs) -> (T, bool); overflowing_sub(rhs) -> (T, bool); overflowing_mul(rhs) -> (T, bool);
    rem_euclid(rhs) -> T; div_euclid(rhs) -> T; count_ones() -> u32; count_zeros() -> u32;
    leading_zeros() -> u32; trailing_zeros() -> u32; leading_ones() -> u32; trailing_ones() -> u32;
    rotate_left(n) -> T; rotate_right(n) -> T; reverse_bits() -> T; swap_bytes() -> T; ilog2() -> u32;
    ilog10() -> u32; ilog(base) -> u32; checked_ilog2() -> Option<u32>; isqrt() -> T;
    to_le_bytes(); to_be_bytes(); to_string() -> String; cmp(&other) -> Ordering;
    partial_cmp(&other) -> Option<Ordering>; clone() -> T`);
  const SIGNED = spec(`abs() -> T; signum() -> T; is_positive() -> bool; is_negative() -> bool;
    unsigned_abs() -> U; checked_abs() -> Option<T>; wrapping_abs() -> T; saturating_neg() -> T`);
  const UNSIGNED = spec(`is_power_of_two() -> bool; next_power_of_two() -> T;
    checked_next_power_of_two() -> Option<T>; div_ceil(rhs) -> T; midpoint(rhs) -> T`);
  const U8 = spec(`is_ascii() -> bool; is_ascii_alphabetic() -> bool; is_ascii_alphanumeric() -> bool;
    is_ascii_digit() -> bool; is_ascii_lowercase() -> bool; is_ascii_uppercase() -> bool;
    is_ascii_whitespace() -> bool; is_ascii_punctuation() -> bool; to_ascii_lowercase() -> u8;
    to_ascii_uppercase() -> u8; eq_ignore_ascii_case(&other) -> bool`);
  const FLOAT = spec(`sqrt() -> T; cbrt() -> T; floor() -> T; ceil() -> T; round() -> T;
    round_ties_even() -> T; trunc() -> T; fract() -> T; abs() -> T; signum() -> T; powi(n) -> T; powf(n) -> T;
    exp() -> T; exp2() -> T; ln() -> T; log(base) -> T; log2() -> T; log10() -> T; sin() -> T; cos() -> T;
    tan() -> T; asin() -> T; acos() -> T; atan() -> T; atan2(other) -> T; hypot(other) -> T; max(other) -> T;
    min(other) -> T; clamp(min, max) -> T; mul_add(a, b) -> T; recip() -> T; to_degrees() -> T;
    to_radians() -> T; copysign(sign) -> T; div_euclid(rhs) -> T; rem_euclid(rhs) -> T; is_nan() -> bool;
    is_infinite() -> bool; is_finite() -> bool; is_sign_positive() -> bool; is_sign_negative() -> bool;
    total_cmp(&other) -> Ordering; partial_cmp(&other) -> Option<Ordering>; to_bits() -> u64;
    to_string() -> String`);
  const BOOL = spec(`then(f) -> Option<?>; then_some(t) -> Option<?>; to_string() -> String`);
  const ORDERING = spec(`is_eq() -> bool; is_ne() -> bool; is_lt() -> bool; is_gt() -> bool; is_le() -> bool;
    is_ge() -> bool; reverse() -> Ordering; then(other) -> Ordering; then_with(f) -> Ordering`);
  const TREENODE = spec(`val: i32; left: Option<Rc<RefCell<TreeNode>>>; right: Option<Rc<RefCell<TreeNode>>>`);
  const LISTNODE = spec(`val: i32; next: Option<Box<ListNode>>`);

  const SIGNED_T = ['i8', 'i16', 'i32', 'i64', 'i128', 'isize'];
  const UNSIGNED_T = ['u8', 'u16', 'u32', 'u64', 'u128', 'usize'];
  const INT_T = SIGNED_T.concat(UNSIGNED_T);
  const FLOAT_T = ['f32', 'f64'];
  const PRIMS = INT_T.concat(FLOAT_T, ['bool', 'char', 'str']);
  const ITER_NAMES = new Set(('Iter IterMut IntoIter Map Filter FilterMap Enumerate Rev Zip Skip Take StepBy ' +
    'Chain Windows Chunks ChunksExact Cloned Copied FlatMap Flatten TakeWhile SkipWhile MapWhile Drain Cycle ' +
    'Scan Inspect Fuse Keys Values ValuesMut IntoKeys IntoValues Split SplitN RSplit Matches Union ' +
    'Intersection Difference SymmetricDifference Range Once Repeat Successors FromFn').split(' '));
  const ITER_ALIAS = { Chars: 'char', Bytes: 'u8', CharIndices: '(usize, char)', SplitWhitespace: '&str',
    SplitAsciiWhitespace: '&str', Lines: '&str', EncodeUtf16: 'u16', ToUppercase: 'char', ToLowercase: 'char' };

  /* ---- the std path tree ----------------------------------------------
   * "name/k": k = m module, s struct, e enum, t trait, M macro, y type, v variant;
   * "f(args) -> R" a function; "NAME: T" a constant.
   */
  const KIND = { m: 'module', s: 'struct', e: 'enum', t: 'trait', M: 'macro', y: 'type', v: 'variant', c: 'const' };
  const ROOT_MACROS = ('assert assert_eq assert_ne cfg column compile_error concat dbg debug_assert ' +
    'debug_assert_eq debug_assert_ne env eprint eprintln file format format_args include include_bytes ' +
    'include_str line matches module_path option_env panic print println stringify thread_local todo ' +
    'unimplemented unreachable vec write writeln').split(' ').map(m => m + '!/M').join(';');
  const INT_MODS = INT_T.map(t => t + '/m').join(';');
  const PATHS = {
    std: `alloc/m; any/m; arch/m; array/m; ascii/m; backtrace/m; borrow/m; boxed/m; cell/m; char/m; clone/m;
      cmp/m; collections/m; convert/m; default/m; env/m; error/m; f32/m; f64/m; ffi/m; fmt/m; fs/m; future/m;
      hash/m; hint/m; io/m; iter/m; marker/m; mem/m; net/m; num/m; ops/m; option/m; os/m; panic/m; path/m;
      pin/m; prelude/m; primitive/m; process/m; ptr/m; rc/m; result/m; slice/m; str/m; string/m; sync/m;
      task/m; thread/m; time/m; vec/m; ${INT_MODS}; ${ROOT_MACROS}`,
    'std::collections': `HashMap/s; HashSet/s; BTreeMap/s; BTreeSet/s; VecDeque/s; BinaryHeap/s; LinkedList/s;
      hash_map/m; hash_set/m; btree_map/m; btree_set/m; vec_deque/m; binary_heap/m; linked_list/m;
      Bound/e; TryReserveError/s`,
    'std::collections::hash_map': `HashMap/s; Entry/e; OccupiedEntry/s; VacantEntry/s; Iter/s; IterMut/s;
      IntoIter/s; Keys/s; Values/s; ValuesMut/s; IntoKeys/s; IntoValues/s; Drain/s; DefaultHasher/s; RandomState/s`,
    'std::collections::btree_map': `BTreeMap/s; Entry/e; OccupiedEntry/s; VacantEntry/s; Iter/s; IterMut/s;
      IntoIter/s; Keys/s; Values/s; ValuesMut/s; IntoKeys/s; IntoValues/s; Range/s; RangeMut/s`,
    'std::collections::hash_set': `HashSet/s; Iter/s; IntoIter/s; Drain/s; Difference/s; Intersection/s;
      Union/s; SymmetricDifference/s`,
    'std::collections::btree_set': `BTreeSet/s; Iter/s; IntoIter/s; Range/s; Difference/s; Intersection/s;
      Union/s; SymmetricDifference/s`,
    'std::collections::vec_deque': 'VecDeque/s; Iter/s; IterMut/s; IntoIter/s; Drain/s',
    'std::collections::binary_heap': 'BinaryHeap/s; PeekMut/s; Iter/s; IntoIter/s; Drain/s',
    'std::collections::linked_list': 'LinkedList/s; Iter/s; IterMut/s; IntoIter/s',
    'std::cmp': `Ordering/e; Reverse/s; PartialEq/t; Eq/t; PartialOrd/t; Ord/t; max(v1, v2) -> T;
      min(v1, v2) -> T; max_by(v1, v2, compare) -> T; min_by(v1, v2, compare) -> T;
      max_by_key(v1, v2, f) -> T; min_by_key(v1, v2, f) -> T`,
    'std::mem': `swap(x, y); replace(dest, src) -> T; take(dest) -> T; drop(x); forget(t);
      size_of() -> usize; size_of_val(val) -> usize; align_of() -> usize; discriminant(v); transmute(src);
      zeroed() -> T; ManuallyDrop/s; MaybeUninit/s; Discriminant/s`,
    'std::iter': `repeat(elt); repeat_n(element, count); repeat_with(f); once(value); once_with(f); empty();
      from_fn(f); successors(first, succ); zip(a, b); Iterator/t; IntoIterator/t; FromIterator/t;
      DoubleEndedIterator/t; ExactSizeIterator/t; FusedIterator/t; Extend/t; Sum/t; Product/t; Peekable/s;
      Rev/s; Map/s; Filter/s; FilterMap/s; Enumerate/s; Zip/s; Chain/s; Take/s; Skip/s; TakeWhile/s;
      SkipWhile/s; MapWhile/s; StepBy/s; Cycle/s; Cloned/s; Copied/s; Flatten/s; FlatMap/s; Scan/s; Fuse/s;
      Inspect/s; Repeat/s; RepeatN/s; RepeatWith/s; Once/s; Empty/s; FromFn/s; Successors/s`,
    'std::fmt': `Display/t; Debug/t; Write/t; Formatter/s; Result/y; Error/s; Arguments/s; Alignment/e;
      Binary/t; Octal/t; LowerHex/t; UpperHex/t; LowerExp/t; UpperExp/t; Pointer/t; DebugList/s;
      DebugMap/s; DebugStruct/s; write(output, args); format(args) -> String`,
    'std::str': `FromStr/t; from_utf8(v) -> Result<&str, Utf8Error>; from_utf8_mut(v); Chars/s; CharIndices/s;
      Bytes/s; Split/s; SplitWhitespace/s; SplitAsciiWhitespace/s; Lines/s; Matches/s; SplitN/s;
      Utf8Error/s; ParseBoolError/s; EncodeUtf16/s`,
    'std::string': 'String/s; ToString/t; FromUtf8Error/s; FromUtf16Error/s; Drain/s; ParseError/y',
    'std::vec': 'Vec/s; IntoIter/s; Drain/s; Splice/s',
    'std::char': `from_digit(num, radix) -> Option<char>; from_u32(i) -> Option<char>;
      from_u32_unchecked(i) -> char; decode_utf16(iter); MAX: char; REPLACEMENT_CHARACTER: char;
      ToUppercase/s; ToLowercase/s; ParseCharError/s; CharTryFromError/s; DecodeUtf16/s; EscapeDefault/s`,
    'std::convert': 'From/t; Into/t; TryFrom/t; TryInto/t; AsRef/t; AsMut/t; Infallible/e; identity(x) -> T',
    'std::ops': `Add/t; Sub/t; Mul/t; Div/t; Rem/t; Neg/t; Not/t; AddAssign/t; SubAssign/t; MulAssign/t;
      DivAssign/t; RemAssign/t; BitAnd/t; BitOr/t; BitXor/t; Shl/t; Shr/t; BitAndAssign/t; BitOrAssign/t;
      BitXorAssign/t; ShlAssign/t; ShrAssign/t; Index/t; IndexMut/t; Deref/t; DerefMut/t; Drop/t; Fn/t;
      FnMut/t; FnOnce/t; RangeBounds/t; Range/s; RangeInclusive/s; RangeFrom/s; RangeTo/s;
      RangeToInclusive/s; RangeFull/s; Bound/e; ControlFlow/e`,
    'std::rc': 'Rc/s; Weak/s',
    'std::cell': `Cell/s; RefCell/s; Ref/s; RefMut/s; OnceCell/s; LazyCell/s; UnsafeCell/s; BorrowError/s;
      BorrowMutError/s`,
    'std::sync': `Arc/s; Weak/s; Mutex/s; MutexGuard/s; RwLock/s; Condvar/s; Once/s; OnceLock/s; LazyLock/s;
      Barrier/s; mpsc/m; atomic/m`,
    'std::num': `ParseIntError/s; ParseFloatError/s; IntErrorKind/e; TryFromIntError/s; NonZero/s;
      NonZeroU32/y; NonZeroU64/y; NonZeroUsize/y; NonZeroI32/y; NonZeroI64/y; Wrapping/s; Saturating/s;
      FpCategory/e`,
    'std::io': `stdin() -> Stdin; stdout() -> Stdout; stderr() -> Stderr; read_to_string(reader); empty(); sink();
      Read/t; Write/t; BufRead/t; Seek/t; BufReader/s; BufWriter/s; LineWriter/s; Stdin/s; Stdout/s;
      Stderr/s; Lines/s; Cursor/s; Error/s; ErrorKind/e; Result/y`,
    'std::hash': 'Hash/t; Hasher/t; BuildHasher/t; BuildHasherDefault/s; DefaultHasher/s; RandomState/s',
    'std::borrow': 'Borrow/t; BorrowMut/t; ToOwned/t; Cow/e',
    'std::boxed': 'Box/s',
    'std::option': 'Option/e; Iter/s; IterMut/s; IntoIter/s',
    'std::result': 'Result/e; Iter/s; IterMut/s; IntoIter/s',
    'std::default': 'Default/t',
    'std::clone': 'Clone/t',
    'std::marker': 'Copy/t; Send/t; Sync/t; Sized/t; Unpin/t; PhantomData/s; PhantomPinned/s',
    'std::any': 'Any/t; TypeId/s; type_name() -> &str; type_name_of_val(val) -> &str',
    'std::array': 'from_fn(cb); from_ref(s); from_mut(s); IntoIter/s; TryFromSliceError/s',
    'std::slice': `from_ref(s); from_mut(s); from_raw_parts(data, len); Iter/s; IterMut/s; Windows/s;
      Chunks/s; ChunksExact/s; RChunks/s; Split/s; ChunkBy/s`,
    'std::ascii': 'escape_default(c); EscapeDefault/s',
    'std::process': 'exit(code); abort(); id() -> u32; Command/s; Child/s; Output/s; ExitCode/s; ExitStatus/s; Stdio/s',
    'std::time': 'Instant/s; Duration/s; SystemTime/s; UNIX_EPOCH: SystemTime',
    'std::thread': 'spawn(f); sleep(dur); scope(f); current(); yield_now(); JoinHandle/s; Thread/s; Builder/s',
    'std::env': 'args(); var(key); vars(); current_dir(); set_var(key, value); Args/s; Vars/s; VarError/e',
    'std::error': 'Error/t',
    'std::ptr': 'null(); null_mut(); eq(a, b) -> bool; swap(x, y); read(src); write(dst, src); NonNull/s; addr_of/M',
    'std::f64': `consts/m; MAX: f64; MIN: f64; MIN_POSITIVE: f64; EPSILON: f64; INFINITY: f64;
      NEG_INFINITY: f64; NAN: f64; DIGITS: u32; RADIX: u32; MANTISSA_DIGITS: u32`,
    'std::f64::consts': `PI: f64; E: f64; TAU: f64; SQRT_2: f64; LN_2: f64; LN_10: f64; LOG2_E: f64;
      LOG10_E: f64; LOG2_10: f64; LOG10_2: f64; FRAC_PI_2: f64; FRAC_PI_3: f64; FRAC_PI_4: f64;
      FRAC_PI_6: f64; FRAC_PI_8: f64; FRAC_1_PI: f64; FRAC_2_PI: f64; FRAC_2_SQRT_PI: f64; FRAC_1_SQRT_2: f64`,
    'std::prelude': 'v1/m; rust_2015/m; rust_2018/m; rust_2021/m; rust_2024/m',
    'std::primitive': PRIMS.map(p => p + '/y').join(';'),
    'std::hint': 'black_box(dummy) -> T; spin_loop(); unreachable_unchecked()',
    'std::path': 'Path/s; PathBuf/s; Component/e',
    'std::fs': 'read_to_string(path); read(path); write(path, contents); File/s; OpenOptions/s; create_dir_all(path)',
    'std::ffi': 'CString/s; CStr/s; OsString/s; OsStr/s',
    'std::pin': 'Pin/s; pin!/M',
    'std::future': 'Future/t; IntoFuture/t; ready(t); pending()',
    'std::task': 'Context/s; Poll/e; Waker/s',
    'std::panic': 'catch_unwind(f); panic_any(msg); set_hook(hook); take_hook(); Location/s; PanicHookInfo/s',
    'std::backtrace': 'Backtrace/s',
    'std::alloc': 'Layout/s; System/s; GlobalAlloc/t; alloc(layout); dealloc(ptr, layout)',
    'std::sync::atomic': `AtomicBool/s; AtomicI32/s; AtomicI64/s; AtomicU32/s; AtomicU64/s; AtomicUsize/s;
      AtomicIsize/s; Ordering/e`,
    'std::sync::mpsc': 'channel(); sync_channel(bound); Sender/s; SyncSender/s; Receiver/s',
  };
  PATHS['std::f32'] = PATHS['std::f64'].replace(/f64/g, 'f32');
  PATHS['std::f32::consts'] = PATHS['std::f64::consts'].replace(/f64/g, 'f32');
  for (const t of INT_T) PATHS['std::' + t] = `MAX: ${t}; MIN: ${t}`;   // legacy std::i32::MAX

  // Associated items of a type, for `Type::`.
  const ctor = (T, extra) => `new() -> ${T}; from(value) -> ${T}; from_iter(iter) -> ${T}; default() -> ${T}` + (extra ? ';' + extra : '');
  const ASSOC = {
    Vec: ctor('Vec<T>', 'with_capacity(capacity) -> Vec<T>'),
    VecDeque: ctor('VecDeque<T>', 'with_capacity(capacity) -> VecDeque<T>'),
    BinaryHeap: ctor('BinaryHeap<T>', 'with_capacity(capacity) -> BinaryHeap<T>'),
    LinkedList: ctor('LinkedList<T>'),
    HashMap: ctor('HashMap<K, V>', 'with_capacity(capacity) -> HashMap<K, V>; with_hasher(hash_builder); with_capacity_and_hasher(capacity, hasher)'),
    HashSet: ctor('HashSet<T>', 'with_capacity(capacity) -> HashSet<T>; with_hasher(hasher); with_capacity_and_hasher(capacity, hasher)'),
    BTreeMap: ctor('BTreeMap<K, V>'),
    BTreeSet: ctor('BTreeSet<T>'),
    String: ctor('String', `with_capacity(capacity) -> String; from_utf8(vec) -> Result<String, FromUtf8Error>;
      from_utf8_lossy(v) -> Cow<str>; from_utf16(v) -> Result<String, FromUtf16Error>`),
    Rc: `new(value) -> Rc<T>; clone(this) -> Rc<T>; ptr_eq(this, other) -> bool; strong_count(this) -> usize;
      weak_count(this) -> usize; downgrade(this) -> Weak<T>; try_unwrap(this) -> Result<T, Rc<T>>;
      into_inner(this) -> Option<T>; unwrap_or_clone(this) -> T; get_mut(this) -> Option<&mut T>;
      make_mut(this) -> &mut T; new_cyclic(data_fn) -> Rc<T>; pin(value)`,
    RefCell: 'new(value) -> RefCell<T>; default() -> RefCell<T>',
    Cell: 'new(value) -> Cell<T>; default() -> Cell<T>',
    Box: 'new(x) -> Box<T>; pin(x); from(value) -> Box<T>; leak(b) -> &mut T; into_raw(b); from_raw(raw)',
    Mutex: 'new(t) -> Mutex<T>',
    Option: 'Some/v; None/v',
    Result: 'Ok/v; Err/v',
    Ordering: 'Less/v; Equal/v; Greater/v',
    Bound: 'Included/v; Excluded/v; Unbounded/v',
    Entry: 'Occupied/v; Vacant/v',
    Cow: 'Borrowed/v; Owned/v',
    ControlFlow: 'Continue/v; Break/v',
    Duration: `new(secs, nanos) -> Duration; from_secs(secs) -> Duration; from_millis(millis) -> Duration;
      from_micros(micros) -> Duration; from_nanos(nanos) -> Duration; from_secs_f64(secs) -> Duration;
      ZERO: Duration; MAX: Duration`,
    Instant: 'now() -> Instant',
    TreeNode: 'new(val) -> TreeNode',
    ListNode: 'new(val) -> ListNode',
    char: `MIN: char; MAX: char; REPLACEMENT_CHARACTER: char; from_digit(num, radix) -> Option<char>;
      from_u32(i) -> Option<char>; from(value) -> char`,
    str: '',
    Iterator: '',
  };
  ASSOC.Arc = ASSOC.Rc.replace(/Rc</g, 'Arc<');
  for (const t of INT_T) ASSOC[t] = `MAX: ${t}; MIN: ${t}; BITS: u32; from_str_radix(src, radix) -> Result<${t}, ParseIntError>`;
  for (const t of FLOAT_T) ASSOC[t] = PATHS['std::' + t].replace(/consts\/m;/, '');
  // Methods that may also be called through the type: `i32::pow(x, 2)`, `char::is_alphanumeric`.
  const ASSOC_METHODS = { char: [CHAR], str: [STR], Option: [OPTION], Result: [RESULT], Ordering: [ORDERING], Iterator: [ITER] };
  for (const t of SIGNED_T) ASSOC_METHODS[t] = [INT, SIGNED];
  for (const t of UNSIGNED_T) ASSOC_METHODS[t] = t === 'u8' ? [INT, UNSIGNED, U8] : [INT, UNSIGNED];
  for (const t of FLOAT_T) ASSOC_METHODS[t] = [FLOAT];

  /* ---- words ---------------------------------------------------------- */
  const KEYWORDS = ('as async await break const continue crate dyn else enum extern false fn for if impl in ' +
    'let loop match mod move mut pub ref return self Self static struct super trait true type unsafe use ' +
    'where while').split(' ');
  const STD_TYPES = ('Vec String Option Result Box HashMap HashSet BTreeMap BTreeSet VecDeque BinaryHeap ' +
    'LinkedList Rc RefCell Cell Arc Mutex Weak Reverse Ordering TreeNode ListNode Entry Cow').split(' ');
  const TRAITS = ('Iterator IntoIterator FromIterator DoubleEndedIterator Clone Copy Debug Display Default ' +
    'PartialEq Eq PartialOrd Ord Hash From Into TryFrom TryInto AsRef ToString FromStr Fn FnMut FnOnce ' +
    'Sized Send Sync Drop Deref Add Sub Mul Div Neg Index').split(' ');
  const MACROS = ('println print eprintln eprint format vec assert assert_eq assert_ne debug_assert panic ' +
    'matches write writeln unreachable todo unimplemented dbg').split(' ');
  const VALUES = ['Some', 'None', 'Ok', 'Err', 'std', 'core'];

  /* ---- text helpers --------------------------------------------------- */
  // Blank out comments and the insides of string/char literals, keeping offsets.
  function mask(src) {
    return src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|b?r?"(?:\\[\s\S]|[^"\\])*"|b?'(?:\\.|[^\\'\n])'/g, m => {
      if (m[0] === '/') return m.replace(/[^\n]/g, ' ');
      const q = m.search(/["']/);
      return m.slice(0, q + 1) + m.slice(q + 1, -1).replace(/[^\n]/g, ' ') + m.slice(-1);
    });
  }
  const OPEN = { ')': '(', ']': '[', '}': '{', '>': '<' };
  // Index of the bracket that opens the one closing at s[i], or -1.
  function matchBack(s, i) {
    const close = s[i], open = OPEN[close];
    let d = 0;
    for (let k = i; k >= 0; k--) {
      if (s[k] === close && !(close === '>' && s[k - 1] === '-')) d++;
      else if (s[k] === open) { d--; if (!d) return k; }
    }
    return -1;
  }
  function splitTop(s, sep) {
    const out = []; let d = 0, cur = '';
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if ('<([{'.includes(ch)) d++;
      else if (')]}'.includes(ch) || (ch === '>' && s[i - 1] !== '-')) d--;
      if (ch === sep && d === 0) { out.push(cur); cur = ''; continue; }
      cur += ch;
    }
    out.push(cur);
    return out;
  }
  // Read from i to the first depth-0 char in `stops`. Angle brackets count only when `angles`.
  function readUntil(s, i, stops, angles) {
    let d = 0;
    for (let k = i; k < s.length; k++) {
      const ch = s[k];
      if (d === 0 && stops.includes(ch)) return { text: s.slice(i, k), end: k, found: true };
      if ('([{'.includes(ch) || (angles && ch === '<')) d++;
      else if (')]}'.includes(ch) || (angles && ch === '>' && s[k - 1] !== '-')) { d--; if (d < 0) return { text: s.slice(i, k), end: k, found: true }; }
    }
    return { text: s.slice(i), end: s.length, found: false };
  }
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hasWord = (s, w) => new RegExp('(^|[^\\w])' + esc(w) + '(?![\\w])').test(s);

  /* ---- types ---------------------------------------------------------- */
  function norm(t) {
    t = (t || '').trim()
      .replace(/'[A-Za-z_]\w*\b\s*,?\s*/g, '')       // lifetimes
      .replace(/\b(?:dyn|impl)\s+/g, '')
      .replace(/\b[a-z_][a-z0-9_]*::/g, '');          // module paths: std::collections::HashMap
    for (;;) {
      const t2 = t.replace(/^&\s*/, '').replace(/^mut\s+/, '').replace(/^\*(?:const|mut)\s+/, '').trim();
      if (t2 === t) return t;
      t = t2;
    }
  }
  function parseType(t) {
    t = norm(t);
    if (!t || t === '?' || t === '_') return null;
    if (t[0] === '[') {
      const inner = t.slice(1, t.lastIndexOf(']'));
      return { name: 'slice', args: [splitTop(inner, ';')[0].trim()], raw: t };
    }
    if (t[0] === '(') {
      const inner = t.slice(1, t.lastIndexOf(')'));
      const parts = splitTop(inner, ',').map(x => x.trim());
      if (parts.length === 1) return parts[0] ? parseType(parts[0]) : { name: 'tuple', args: [], raw: '()' };
      return { name: 'tuple', args: parts.filter(Boolean), raw: t };
    }
    const m = t.match(/^(\w+)\s*(?:<([\s\S]*)>)?/);
    if (!m) return null;
    let name = m[1], args = m[2] ? splitTop(m[2], ',').map(x => x.trim()).filter(Boolean) : [];
    if (/^(Iterator|DoubleEndedIterator|ExactSizeIterator|IntoIterator)$/.test(name)) {
      args = [(args.find(a => /^Item\s*=/.test(a)) || 'Item = ?').replace(/^Item\s*=\s*/, '')];
      name = 'Iter';
    } else if (ITER_ALIAS[name]) { args = [ITER_ALIAS[name]]; name = 'Iter'; }
    else if (name === 'Range' || name === 'RangeInclusive') name = 'Range';
    return { name: name, args: args, raw: t };
  }
  function stripRef(t) { return norm(t); }
  function derefOf(t) {
    const p = parseType(t);
    if (!p) return '?';
    if (['Box', 'Rc', 'Arc', 'Ref', 'RefMut'].includes(p.name)) return p.args[0] || '?';
    if (p.name === 'String') return 'str';
    if (p.name === 'Vec') return '[' + (p.args[0] || '?') + ']';
    return p.raw;
  }
  function concatOf(t) {
    const p = parseType(t);
    if (!p) return '?';
    if (p.name === 'Vec' || p.name === 'slice') return 'Vec<' + (p.args[0] || '?') + '>';
    if (['String', 'str', 'char'].includes(p.name)) return 'String';
    return '?';
  }
  const unsignedOf = t => t.replace(/^i/, 'u');
  // What iterating over a value of this type yields (for `for x in ...`).
  function itemOf(t) {
    const p = parseType(t);
    if (!p) return '';
    if (['Iter', 'Peekable', 'Range', 'Vec', 'slice', 'VecDeque', 'HashSet', 'BTreeSet', 'BinaryHeap',
      'LinkedList', 'Option'].includes(p.name)) return p.args[0] || '';
    if (['HashMap', 'BTreeMap'].includes(p.name)) return '(' + (p.args[0] || '?') + ', ' + (p.args[1] || '?') + ')';
    return '';
  }
  const isIterLike = p => p && ['Iter', 'Peekable', 'Range'].includes(p.name);

  function inst(tbl, map, self, out) {
    for (const e of tbl) {
      if (out.some(o => o.name === e.name)) continue;
      const ret = e.ret.replace(/\b(T|K|V|E|U|Self|OWNED|DEREF|CONCAT)\b/g, k =>
        k === 'Self' ? self : k === 'OWNED' ? stripRef(map.T || '?') : k === 'DEREF' ? derefOf(map.T || '?')
          : k === 'CONCAT' ? concatOf(map.T || '?') : k === 'U' ? unsignedOf(map.T || '?') : (map[k] || '?'));
      out.push({ name: e.name, field: e.field, ret: ret, label: labelOf(e, map.prim) });
    }
    return out;
  }
  function labelOf(e, prim) {
    let r = e.ret;
    if (prim) r = r.replace(/\bT\b/g, prim).replace(/\bU\b/g, unsignedOf(prim));
    if (e.field) return r;
    const sig = e.name + '(' + e.args + ')' + (r ? ' → ' + r : '');
    return sig.length > 44 ? e.name + '(' + e.args + ')' : sig;
  }

  // Methods and fields of a type, with return types filled in.
  function membersFor(t, ctx, depth) {
    depth = depth || 0;
    const p = parseType(t);
    if (!p || depth > 6) return null;
    const a = p.args, map = { T: a[0] || '?', K: a[0] || '?', V: a[1] || '?', E: a[1] || '?' };
    const out = [], add = (...tbls) => { for (const tb of tbls) inst(tb, map, p.raw, out); return out; };
    const deref = inner => { const m = membersFor(inner, ctx, depth + 1); if (m) for (const e of m) if (!out.some(o => o.name === e.name)) out.push(e); return out; };
    const n = p.name;
    if (INT_T.includes(n) || FLOAT_T.includes(n)) {
      map.T = n; map.prim = n;
      return add.apply(null, ASSOC_METHODS[n]);
    }
    switch (n) {
      case 'Vec': return add(VEC, SLICE);
      case 'slice': return add(SLICE);
      case 'String': return add(STRING, STR);
      case 'str': return add(STR);
      case 'HashMap': return add(MAP, HASHMAP);
      case 'BTreeMap': return add(MAP, BTREEMAP);
      case 'HashSet': return add(SET, HASHSET);
      case 'BTreeSet': return add(SET, BTREESET);
      case 'VecDeque': return add(DEQUE);
      case 'BinaryHeap': return add(HEAP);
      case 'LinkedList': return add(LIST);
      case 'Entry': return add(ENTRY);
      case 'OccupiedEntry': return add(OCCUPIED);
      case 'VacantEntry': return add(VACANT);
      case 'Option': return add(OPTION);
      case 'Result': return add(RESULT);
      case 'Iter': return add(ITER);
      case 'Peekable': return add(PEEKABLE, ITER);
      case 'Range': return add(RANGE, ITER);
      case 'Rc': case 'Arc': add(RC); return deref(map.T);
      case 'Weak': return add(WEAK);
      case 'Box': add(RC); return deref(map.T);
      case 'Ref': case 'RefMut': case 'MutexGuard': case 'PeekMut': return deref(map.T);
      case 'RefCell': return add(REFCELL);
      case 'Cell': return add(CELL);
      case 'Mutex': return add(MUTEX);
      case 'char': return add(CHAR);
      case 'bool': return add(BOOL);
      case 'Ordering': return add(ORDERING);
      case 'Reverse': return add(spec('0: T'));
      case 'TreeNode': return add(TREENODE);
      case 'ListNode': return add(LISTNODE);
      case 'tuple': return a.map((x, i) => ({ name: String(i), field: true, ret: x, label: x }));
    }
    if (ITER_NAMES.has(n)) return add(ITER);
    const u = ctx && userType(ctx, n);
    if (u && (u.fields.length || u.methods.length)) return u.fields.concat(u.methods);
    return null;
  }
  function memberRet(t, name, ctx, wantField) {
    const ms = membersFor(t, ctx);
    const e = ms && ms.find(m => m.name === name && (wantField === undefined || !!m.field === wantField));
    return e ? e.ret : '';
  }
  function indexInto(t, range) {
    const p = parseType(t);
    if (!p) return '';
    if (['Vec', 'slice', 'VecDeque'].includes(p.name)) return range ? '[' + (p.args[0] || '?') + ']' : (p.args[0] || '');
    if (['String', 'str'].includes(p.name)) return range ? 'str' : '';
    if (['HashMap', 'BTreeMap'].includes(p.name)) return p.args[1] || '';
    if (['Box', 'Rc', 'Ref', 'RefMut'].includes(p.name)) return indexInto(p.args[0], range);
    return '';
  }

  // Return types that hold whatever the receiver is (used when the receiver is unknown).
  const GENERIC_RET = { len: 'usize', count: 'usize', to_string: 'String', chars: 'Iter<char>', bytes: 'Iter<u8>',
    char_indices: 'Iter<(usize, char)>', as_bytes: '&[u8]', trim: '&str', as_str: '&str', to_uppercase: 'String',
    to_lowercase: 'String', split_whitespace: 'Iter<&str>', lines: 'Iter<&str>', peekable: 'Peekable<?>',
    is_empty: 'bool', contains: 'bool', any: 'bool', all: 'bool', position: 'Option<usize>' };
  for (const k of ('iter iter_mut into_iter keys values values_mut into_keys into_values map filter filter_map ' +
    'flat_map flatten enumerate rev zip skip take skip_while take_while map_while step_by chain cloned copied ' +
    'cycle inspect scan windows chunks chunks_exact split splitn rsplit drain union intersection difference ' +
    'symmetric_difference').split(' ')) GENERIC_RET[k] = 'Iter<?>';

  /* ---- user-defined types --------------------------------------------- */
  function userInfo(ctx) {
    if (ctx.user) return ctx.user;
    const M = ctx.M, impls = [], fns = [], structs = {}, enums = {};
    const ir = /\bimpl\b\s*(?:<[^{]*?>)?\s*(?:[\w:<>, ]+?\s+for\s+)?(\w+)[^{;]*\{/g;
    let m;
    while ((m = ir.exec(M))) {
      const open = m.index + m[0].length - 1;
      let d = 0, k = open;
      for (; k < M.length; k++) { if (M[k] === '{') d++; else if (M[k] === '}' && !--d) break; }
      impls.push({ name: m[1], start: open, end: k });
    }
    const fr = /\bfn\s+(\w+)\s*(?:<[^(]*>)?\s*\(/g;
    while ((m = fr.exec(M))) {
      const args = readUntil(M, m.index + m[0].length, ')', false);
      const after = M.slice(args.end + 1);
      const r = after.match(/^\s*->\s*/);
      const ret = r ? readUntil(after, r[0].length, '{;', true).text.replace(/\bwhere\b[\s\S]*$/, '').trim() : '';
      const owner = impls.filter(im => m.index > im.start && m.index < im.end).pop();
      fns.push({ name: m[1], args: args.text.replace(/\s+/g, ' ').trim(), ret: ret, owner: owner ? owner.name : '',
        method: /^\s*&?\s*(?:'\w+\s+)?(?:mut\s+)?self\b/.test(args.text), index: m.index });
    }
    const sr = /\bstruct\s+(\w+)\s*(?:<[^{;]*>)?\s*\{/g;
    while ((m = sr.exec(M))) {
      const body = readUntil(M, m.index + m[0].length, '}', false).text;
      structs[m[1]] = splitTop(body, ',').map(f => f.replace(/^\s*(?:pub(?:\([^)]*\))?\s+)?/, '').match(/^(\w+)\s*:\s*([\s\S]+)$/))
        .filter(Boolean).map(f => ({ name: f[1], field: true, ret: f[2].trim(), label: f[2].trim() }));
    }
    const er = /\benum\s+(\w+)\s*(?:<[^{;]*>)?\s*\{/g;
    while ((m = er.exec(M))) {
      const body = readUntil(M, m.index + m[0].length, '}', false).text;
      enums[m[1]] = splitTop(body, ',').map(v => (v.match(/^\s*(?:#\[[^\]]*\]\s*)*(\w+)/) || [])[1]).filter(Boolean);
    }
    ctx.user = { impls, fns, structs, enums };
    return ctx.user;
  }
  function userType(ctx, name) {
    const u = userInfo(ctx);
    const own = u.fns.filter(f => f.owner === name);
    const fnItem = f => ({ name: f.name, field: false, ret: f.ret.replace(/\bSelf\b/g, name),
      label: f.name + '(' + f.args.replace(/^\s*&?\s*(?:mut\s+)?self\s*,?\s*/, '').replace(/:\s*[^,]+/g, '') + ')' + (f.ret ? ' → ' + f.ret : '') });
    return { fields: u.structs[name] || [], methods: own.filter(f => f.method).map(fnItem),
      assoc: own.map(fnItem), variants: u.enums[name] || null };
  }
  function implAt(ctx, off) {
    const im = userInfo(ctx).impls.filter(i => off > i.start && off < i.end).pop();
    return im ? im.name : '';
  }

  /* ---- expression chains ---------------------------------------------- */
  // Parse the postfix chain ending at s[end): base + [.field, .call(), [idx], ?].
  function parseChain(s, end) {
    const ops = [];
    let p = end, base = null;
    const ws = () => { while (p > 0 && /\s/.test(s[p - 1])) p--; };
    const wordBack = () => { const e = p; while (p > 0 && /\w/.test(s[p - 1])) p--; return s.slice(p, e); };
    let pgen = '';
    const pathBack = () => {
      const segs = [];
      while (s.slice(p - 2, p) === '::') {
        p -= 2; ws();
        if (s[p - 1] === '>') {
          const lt = matchBack(s, p - 1); if (lt < 0) break;
          if (!pgen) pgen = s.slice(lt + 1, p - 1);
          p = lt; if (s.slice(p - 2, p) === '::') continue; ws();
        }
        const w = wordBack();
        if (!w) break;
        segs.unshift(w); ws();
      }
      return segs;
    };
    for (let guard = 0; guard < 80 && !base; guard++) {
      ws();
      if (p <= 0) return null;
      const c = s[p - 1];
      if (c === '?') { ops.push({ op: 'try' }); p--; continue; }
      if (c === ')') {
        const open = matchBack(s, p - 1);
        if (open < 0) return null;
        const args = s.slice(open + 1, p - 1);
        p = open; ws();
        let gen = '';
        if (s[p - 1] === '>' && s[p - 2] !== '-') {
          const lt = matchBack(s, p - 1);
          if (lt < 2 || s.slice(lt - 2, lt) !== '::') return null;
          gen = s.slice(lt + 1, p - 1); p = lt - 2;
        }
        if (s[p - 1] === '!') { p--; base = { kind: 'macro', name: wordBack(), args: args }; break; }
        const w = /\w/.test(s[p - 1] || '') ? wordBack() : '';
        if (!w) { base = { kind: 'paren', inner: args }; break; }
        const save = p; ws();
        if (s[p - 1] === '.' && s[p - 2] !== '.') { ops.push({ op: 'call', name: w, args: args, gen: gen }); p--; continue; }
        if (s.slice(p - 2, p) === '::') { { const segs = pathBack(); base = { kind: 'pathcall', segs: segs, name: w, args: args, gen: gen, tgen: pgen }; } break; }
        p = save;
        base = { kind: 'call', name: w, args: args };
        break;
      }
      if (c === ']') {
        const open = matchBack(s, p - 1);
        if (open < 0) return null;
        const inner = s.slice(open + 1, p - 1);
        p = open;
        if (s[p - 1] === '!') { p--; base = { kind: 'macro', name: wordBack(), args: inner }; break; }
        ws();
        if (!/[\w)\]?]/.test(s[p - 1] || '')) { base = { kind: 'array', inner: inner }; break; }
        ops.push({ op: 'index', range: /\.\./.test(inner) });
        continue;
      }
      if (c === '"') { const q = s.lastIndexOf('"', p - 2); base = { kind: 'lit', type: s[q - 1] === 'b' ? '&[u8]' : '&str' }; break; }
      if (c === "'") { const q = s.lastIndexOf("'", p - 2); base = { kind: 'lit', type: s[q - 1] === 'b' ? 'u8' : 'char' }; break; }
      if (/\w/.test(c)) {
        const w = wordBack();
        if (/^\d/.test(w)) {
          if (s[p - 1] === '.' && /\d/.test(s[p - 2] || '')) {           // 1.5 / 2.0f32
            p--; wordBack();
            const suf = w.match(/(f32|f64)$/);
            base = { kind: 'lit', type: suf ? suf[1] : 'f64' }; break;
          }
          if (s[p - 1] === '.' && /[\w)\]]/.test(s[p - 2] || '')) { ops.push({ op: 'field', name: w }); p--; continue; }
          const suf = w.match(/(i8|i16|i32|i64|i128|isize|u8|u16|u32|u64|u128|usize|f32|f64)$/);
          base = { kind: 'lit', type: suf ? suf[1] : 'i32' }; break;
        }
        const save = p; ws();
        if (s[p - 1] === '.' && s[p - 2] !== '.') { ops.push({ op: 'field', name: w }); p--; continue; }
        if (s.slice(p - 2, p) === '::') { base = { kind: 'pathval', segs: pathBack(), name: w }; break; }
        p = save;
        base = w === 'true' || w === 'false' ? { kind: 'lit', type: 'bool' } : { kind: 'var', name: w, pos: p };
        break;
      }
      return null;
    }
    if (!base) return null;
    ops.reverse();
    return { base: base, ops: ops, start: p };
  }

  function chainType(ctx, s, end, offBase, depth) {
    const ch = parseChain(s, end);
    if (!ch) return { type: '', ops: [] };
    let t = baseType(ctx, ch.base, offBase + ch.start, depth);
    for (const op of ch.ops) t = applyOp(ctx, t, op);
    return { type: t, ops: ch.ops };
  }

  function applyOp(ctx, t, op) {
    if (op.op === 'try') {
      const p = parseType(t);
      return p && (p.name === 'Option' || p.name === 'Result') ? (p.args[0] || '') : '';
    }
    if (op.op === 'index') return t ? indexInto(t, op.range) : '';
    if (op.op === 'field') return t ? memberRet(t, op.name, ctx, true) : '';
    // call
    if (op.gen && ['collect', 'sum', 'product', 'into'].includes(op.name)) return op.gen;
    if (op.gen && op.name === 'parse') return 'Result<' + op.gen + ', ?>';
    let r = t ? memberRet(t, op.name, ctx, false) : '';
    if (!r && op.name === 'clone' && t) r = t;
    if (!r && !t) r = GENERIC_RET[op.name] || '';
    if (!r && t && op.name === 'iter' && parseType(t)) r = 'Iter<?>';
    return r;
  }

  const CONTAINERS = ['Vec', 'VecDeque', 'BinaryHeap', 'LinkedList', 'HashMap', 'HashSet', 'BTreeMap', 'BTreeSet'];
  function baseType(ctx, b, pos, depth) {
    depth = (depth || 0) + 1;
    if (depth > 12) return '';
    switch (b.kind) {
      case 'lit': return b.type;
      case 'var':
        if (b.name === 'self') return implAt(ctx, pos);
        return declaredType(ctx, b.name, pos, depth);
      case 'paren': return exprType(ctx, b.inner, depth, pos);
      case 'array': {
        const first = splitTop(splitTop(b.inner, ';')[0], ',')[0];
        return '[' + (exprType(ctx, first, depth, pos) || '?') + ']';
      }
      case 'macro':
        if (b.name === 'vec') {
          const first = splitTop(splitTop(b.inner || b.args, ';')[0], ',')[0];
          return 'Vec<' + (first.trim() ? exprType(ctx, first, depth, pos) || '?' : '?') + '>';
        }
        if (b.name === 'format') return 'String';
        return '';
      case 'pathval': {
        const ty = b.segs[b.segs.length - 1] || '';
        if (INT_T.includes(ty) || FLOAT_T.includes(ty) || ty === 'consts') return ty === 'consts' ? b.segs[b.segs.length - 2] || 'f64' : ty;
        if (ty === 'Ordering') return 'Ordering';
        if (ty === 'Self') return implAt(ctx, pos);
        return /^[A-Z]/.test(ty) ? ty : '';
      }
      case 'call': {
        const a0 = splitTop(b.args, ',')[0] || '';
        if (b.name === 'Some') return 'Option<' + (exprType(ctx, a0, depth, pos) || '?') + '>';
        if (b.name === 'Ok') return 'Result<' + (exprType(ctx, a0, depth, pos) || '?') + ', ?>';
        if (b.name === 'Err') return 'Result<?, ' + (exprType(ctx, a0, depth, pos) || '?') + '>';
        if (b.name === 'Reverse') return 'Reverse<' + (exprType(ctx, a0, depth, pos) || '?') + '>';
        if (b.name === 'max' || b.name === 'min') return exprType(ctx, a0, depth, pos);
        const f = userInfo(ctx).fns.find(x => x.name === b.name && !x.owner);
        return f ? f.ret : '';
      }
      case 'pathcall': {
        let ty = b.segs[b.segs.length - 1] || '';
        if (ty === 'Self') ty = implAt(ctx, pos);
        const a0 = splitTop(b.args, ',')[0] || '';
        const inner = () => exprType(ctx, a0, depth, pos) || '?';
        if (b.name === 'swap' || b.name === 'drop') return '';
        if (['take', 'replace'].includes(b.name) && ty === 'mem') return inner();
        if (['max', 'min'].includes(b.name) && ty === 'cmp') return inner();
        if (CONTAINERS.includes(ty) && ['new', 'with_capacity', 'from', 'from_iter', 'default'].includes(b.name)) {
          if (b.gen) return ty + '<' + b.gen + '>';
          return ty + (b.tgen ? '<' + b.tgen + '>' : /Map$/.test(ty) ? '<?, ?>' : '<?>');
        }
        if (['Rc', 'Arc', 'Box', 'RefCell', 'Cell', 'Mutex'].includes(ty) && b.name === 'new') return ty + '<' + inner() + '>';
        if (['Rc', 'Arc'].includes(ty) && b.name === 'clone') return inner();
        const a = assocItems(ctx, [ty], pos);
        const e = a && a.find(x => x.text === b.name);
        if (e && e.ret) return e.ret.replace(/\bT\b/g, '?').replace(/\bK\b|\bV\b/g, '?');
        return '';
      }
    }
    return '';
  }

  // Type of a free-standing expression (an initializer, a for-loop source...).
  function exprType(ctx, e, depth, pos) {
    depth = (depth || 0) + 1;
    if (depth > 12) return '';
    e = (e || '').trim().replace(/^(?:&\s*mut\s+|&|\*|-|!)+/, '').trim();
    if (!e) return '';
    const as = e.match(/\bas\s+([\w:]+)\s*$/);
    if (as) return as[1];
    const parts = splitTop(e, ',');
    if (parts.length > 1 && parts[parts.length - 1].trim()) return '(' + parts.map(x => exprType(ctx, x, depth, pos) || '?').join(', ') + ')';
    // a range at depth 0
    let d = 0;
    for (let i = 0; i < e.length - 1; i++) {
      const ch = e[i];
      if ('([{'.includes(ch)) d++; else if (')]}'.includes(ch)) d--;
      else if (d === 0 && ch === '.' && e[i + 1] === '.') {
        const lo = e.slice(0, i), hi = e.slice(i + 2).replace(/^=/, '');
        const tl = lo.trim() && !/^\d+$/.test(lo.trim()) ? exprType(ctx, lo, depth, pos) : '';
        const th = hi.trim() ? exprType(ctx, hi, depth, pos) : '';
        return 'Range<' + (tl || th || 'i32') + '>';
      }
    }
    d = 0;
    for (let i = 0; i < e.length - 1; i++) {
      const ch = e[i], two = e.slice(i, i + 2);
      if ('([{'.includes(ch)) d++; else if (')]}'.includes(ch)) d--;
      else if (d === 0 && ['==', '!=', '<=', '>=', '&&', '||'].includes(two)) return 'bool';
    }
    return chainType(ctx, e, e.length, pos - e.length, depth).type;
  }

  // Bind `name` inside a pattern matched against `type`.
  function destructure(pat, type, name) {
    pat = pat.trim().replace(/^(?:&\s*mut\s+|&|mut\s+|ref\s+)+/, '').trim();
    const ann = pat.match(/^(\w+)\s*:\s*([\s\S]+)$/);
    if (ann) return ann[1] === name ? ann[2] : '';
    if (pat === name) return type;
    if (!type) return '';
    const p = parseType(type);
    const m = pat.match(/^(Some|Ok|Err|Reverse)\s*\(([\s\S]*)\)$/);
    if (m) {
      if (!p) return '';
      const sub = m[1] === 'Err' ? p.args[1] : p.args[0];
      return sub ? destructure(m[2], sub, name) : '';
    }
    if (pat[0] === '(' || pat[0] === '[') {
      const parts = splitTop(pat.slice(1, -1), ',');
      const idx = parts.findIndex(x => hasWord(x, name));
      if (idx < 0 || !p) return '';
      const sub = p.name === 'tuple' ? p.args[idx] : p.name === 'slice' ? p.args[0] : '';
      return sub ? destructure(parts[idx], sub, name) : '';
    }
    return '';
  }

  const CLOSURE_ITEM = new Set(('map for_each filter filter_map flat_map inspect map_while any all position ' +
    'rposition find find_map max_by_key min_by_key take_while skip_while partition is_sorted_by_key').split(' '));
  const CLOSURE_PAIR = new Set('max_by min_by reduce'.split(' '));
  const CLOSURE_ACC = new Set('fold scan try_fold rfold'.split(' '));
  const CLOSURE_ELEM = new Set(('sort_by_key sort_unstable_by_key sort_by_cached_key retain retain_mut ' +
    'binary_search_by partition_point dedup_by_key binary_search_by_key').split(' '));

  // Where and how `name` was bound before offset `pos`; the latest binding wins.
  function declaredType(ctx, name, pos, depth) {
    depth = (depth || 0) + 1;
    if (depth > 12) return '';
    const M = ctx.M, tb = M.slice(0, pos), n = esc(name);
    let best = -1, bestFn = null, m;
    const offer = (idx, fn) => { if (idx > best) { best = idx; bestFn = fn; } };
    // name: Type  (fn params, let with a type, closure params with a type)
    let re = new RegExp('(?:\\blet\\s+(?:mut\\s+)?|[(,|]\\s*(?:mut\\s+)?|\\b(?:static|const)\\s+(?:mut\\s+)?)' + n + '\\s*:(?!:)\\s*', 'g');
    while ((m = re.exec(tb))) {
      const ty = readUntil(tb, m.index + m[0].length, ',)=;{|', true).text.trim();
      if (/^[&\[(A-Za-z_]/.test(ty)) offer(m.index, () => ty);
    }
    // let name = init;
    re = new RegExp('\\blet\\s+(?:mut\\s+)?' + n + '\\s*=(?!=)\\s*', 'g');
    while ((m = re.exec(tb))) {
      const r = readUntil(tb, m.index + m[0].length, ';', false);
      if (r.found) { const st = m.index + m[0].length, txt = r.text; offer(m.index, () => exprType(ctx, txt, depth, st + txt.length)); }
    }
    // let (a, b) = ..;  let Some(x) = .. else {..};
    re = /\blet\s+((?:Some|Ok|Err)\s*\(|\(|\[)/g;
    while ((m = re.exec(tb))) {
      const open = m.index + m[0].length - 1;
      const close = readUntil(tb, open + 1, ')]', false);
      const pat = tb.slice(m.index + 4, close.end + 1).replace(/^\s*(?:mut\s+)?/, '');
      if (!hasWord(pat, name)) continue;
      const rest = tb.slice(close.end + 1);
      const eq = rest.match(/^\s*(?::\s*([^=]+?))?\s*=(?!=)\s*/);
      if (!eq) continue;
      const st = close.end + 1 + eq[0].length;
      const r = readUntil(tb, st, ';', false);
      if (!r.found) continue;
      const init = r.text.replace(/\belse\s*\{[\s\S]*$/, '');
      const annot = eq[1];
      offer(m.index, () => destructure(pat, annot || exprType(ctx, init, depth, st + init.length), name));
    }
    // for pat in expr {
    re = /\bfor\s+([^{};]*?)\s+in\s+/g;
    while ((m = re.exec(tb))) {
      if (!hasWord(m[1], name)) continue;
      const st = m.index + m[0].length;
      const r = readUntil(tb, st, '{', false);
      if (!r.found) continue;
      const pat = m[1], txt = r.text;
      offer(m.index, () => destructure(pat, itemOf(exprType(ctx, txt, depth, st + txt.length)), name));
    }
    // if let / while let pat = expr {
    re = /\b(?:if|while)\s+let\s+/g;
    while ((m = re.exec(tb))) {
      const st0 = m.index + m[0].length;
      const pr = readUntil(tb, st0, '=', false);
      if (!pr.found || tb[pr.end + 1] === '=') continue;
      const pat = pr.text;
      if (!hasWord(pat, name)) continue;
      const st = pr.end + 1;
      const r = readUntil(tb, st, '{', false);
      if (!r.found) continue;
      const txt = r.text;
      offer(m.index, () => destructure(pat, exprType(ctx, txt, depth, st + txt.length), name));
    }
    // closure params:  recv.map(|x| ...   .fold(0, |acc, x| ...   .sort_by(|a, b| ...
    re = /([(,]\s*)(?:move\s+)?\|([^|]*)\|/g;
    while ((m = re.exec(tb))) {
      const params = splitTop(m[2], ',');
      const pi = params.findIndex(x => hasWord(x, name));
      if (pi < 0) continue;
      // find the call this closure is an argument of
      let k = m.index + 1, d = 0;
      if (tb[m.index] !== '(') {
        for (k = m.index; k >= 0; k--) { const ch = tb[k]; if (')]}'.includes(ch)) d++; else if ('([{'.includes(ch)) { if (!d) break; d--; } }
        if (k < 0 || tb[k] !== '(') continue;
        k++;
      }
      const head = tb.slice(0, k - 1).match(/\.\s*(\w+)\s*(?:::\s*<[^()]*>)?\s*$/);
      if (!head) continue;
      const method = head[1], dotAt = k - 1 - head[0].length, idx = m.index;
      offer(idx, () => {
        const rt = chainType(ctx, tb, dotAt, 0, depth).type;
        const p = parseType(rt);
        let types = [];
        if (isIterLike(p)) {
          const it = itemOf(rt);
          if (CLOSURE_ITEM.has(method)) types = [it];
          else if (CLOSURE_PAIR.has(method)) types = [it, it];
          else if (CLOSURE_ACC.has(method)) types = ['', it];
        } else if (p && ['Vec', 'slice', 'VecDeque'].includes(p.name)) {
          const el = p.args[0] || '';
          if (/^sort(_unstable)?_by$|^dedup_by$/.test(method)) types = [el, el];
          else if (CLOSURE_ELEM.has(method)) types = [el];
        } else if (p && (p.name === 'Option' || p.name === 'Result')) {
          types = method === 'map_or' || method === 'map_or_else' ? [p.args[0]] : [p.args[0]];
        } else if (p && ['HashMap', 'BTreeMap'].includes(p.name) && method === 'retain') types = [p.args[0], p.args[1]];
        else if (p && p.name === 'Entry' && method === 'and_modify') types = [p.args[1]];
        else if (p && ['HashSet', 'BTreeSet', 'BinaryHeap'].includes(p.name) && method === 'retain') types = [p.args[0]];
        return destructure(params[pi], types[pi] || '', name);
      });
    }
    if (best < 0) {
      // struct field accessed bare? no: unknown
      return '';
    }
    return bestFn() || '';
  }

  /* ---- paths ---------------------------------------------------------- */
  function pathSpecItems(s) {
    return s.split(';').map(x => x.trim()).filter(Boolean).map(x => {
      let m = x.match(/^([\w!]+)\/(\w)$/);
      if (m) return { text: m[1], label: KIND[m[2]], ret: '' };
      m = x.match(/^(\w+)\(([^)]*)\)\s*(?:->\s*(.+))?$/);
      if (m) return { text: m[1], label: m[1] + '(' + m[2] + ')' + (m[3] ? ' → ' + m[3] : ''), ret: m[3] || '' };
      m = x.match(/^(\w+)\s*:\s*(.+)$/);
      if (m) return { text: m[1], label: m[2], ret: m[2] };
      throw new Error('rustcomplete: bad path spec ' + x);
    });
  }
  function assocItems(ctx, segs, pos) {
    let ty = segs[segs.length - 1];
    if (ty === 'Self') ty = implAt(ctx, pos);
    let out = null;
    if (ASSOC[ty] !== undefined) out = pathSpecItems(ASSOC[ty]);
    for (const tb of ASSOC_METHODS[ty] || []) {
      out = out || [];
      for (const e of tb) if (!out.some(o => o.text === e.name)) out.push({ text: e.name, label: labelOf(e, PRIMS.includes(ty) ? ty : ''), ret: e.ret });
    }
    const u = userType(ctx, ty);
    if (u.variants) { out = out || []; for (const v of u.variants) out.push({ text: v, label: 'variant', ret: ty }); }
    if (u.assoc.length) { out = out || []; for (const f of u.assoc) if (!out.some(o => o.text === f.name)) out.push({ text: f.name, label: f.label, ret: f.ret }); }
    return out && out.length ? out : null;
  }
  function resolvePath(ctx, segs, pos) {
    if (!segs.length) return null;
    segs = segs.slice();
    if (segs[0] === 'core' || segs[0] === 'alloc') segs[0] = 'std';
    if (segs[0] === '' ) segs.shift();
    const key = segs.join('::');
    if (PATHS[key]) return pathSpecItems(PATHS[key]);
    const a = assocItems(ctx, segs, pos);
    if (a) return a;
    if (segs[0] !== 'std') {
      if (PATHS['std::' + key]) return pathSpecItems(PATHS['std::' + key]);
      const k2 = Object.keys(PATHS).filter(k => k.endsWith('::' + key)).sort((x, y) => x.length - y.length)[0];
      if (k2) return pathSpecItems(PATHS[k2]);
    }
    return null;
  }
  // Inside a `use` statement? Return the path prefix at offset (e.g. ['std','collections']).
  function usePath(M, off) {
    const tb = M.slice(0, off);
    const re = /(^|[;{}\n])\s*(?:pub(?:\s*\([^)]*\))?\s+)?use\s+/g;
    let m, last = -1;
    while ((m = re.exec(tb))) last = m.index + m[0].length;
    if (last < 0) return null;
    const seg = tb.slice(last);
    if (seg.includes(';')) return null;
    const stack = []; let cur = '';
    for (const ch of seg) {
      if (ch === '{') { stack.push(cur); cur = ''; }
      else if (ch === ',') cur = '';
      else if (ch === '}') { stack.pop(); cur = ''; }
      else if (!/\s/.test(ch)) cur += ch;
    }
    const path = stack.join('') + cur;
    if (!/::$/.test(path)) return null;
    return path.replace(/^::/, '').slice(0, -2).split('::');
  }
  function pathBefore(M, off) {
    let p = off;
    if (M.slice(p - 2, p) !== '::') return null;
    const segs = [];
    while (M.slice(p - 2, p) === '::') {
      p -= 2;
      while (p > 0 && /\s/.test(M[p - 1])) p--;
      if (M[p - 1] === '>') {
        const lt = matchBack(M, p - 1);
        if (lt < 0) return null;
        p = lt;
        if (M.slice(p - 2, p) === '::') continue;
        if (M[p - 1] === undefined || !/\w/.test(M[p - 1])) return null;   // <T as Trait>::
      }
      const e = p;
      while (p > 0 && /\w/.test(M[p - 1])) p--;
      if (p === e) break;
      segs.unshift(M.slice(p, e));
    }
    return segs.length ? segs : null;
  }

  /* ---- the hint function ---------------------------------------------- */
  let allMethods = null;
  function methodNames() {
    if (!allMethods) {
      const s = new Set();
      for (const tb of [SLICE, VEC, STR, STRING, MAP, HASHMAP, BTREEMAP, SET, BTREESET, ENTRY, DEQUE, HEAP, OPTION,
        RESULT, ITER, PEEKABLE, REFCELL, CHAR, INT, SIGNED, UNSIGNED, FLOAT]) for (const e of tb) if (!e.field) s.add(e.name);
      allMethods = Array.from(s);
    }
    return allMethods;
  }

  // Type of the expression ending at offset `end` in `src` (exported for tests and tooling).
  function typeAt(src, end) {
    const ctx = { M: mask(src) };
    return chainType(ctx, ctx.M, end, 0, 0).type;
  }

  function hint(cm) {
    const cur = cm.getCursor(), line = cm.getLine(cur.line);
    let start = cur.ch;
    while (start && /\w/.test(line.charAt(start - 1))) start--;
    const word = line.slice(start, cur.ch);
    const from = CodeMirror.Pos(cur.line, start);
    const src = cm.getValue();
    const off = cm.indexFromPos(from);
    const ctx = { M: mask(src) };
    const M = ctx.M;
    if (/\d/.test(word.charAt(0))) return null;

    let items = null, mode = '';
    const up = usePath(M, off);
    if (up) { items = resolvePath(ctx, up, off); mode = 'path'; }
    else if (M.slice(off - 2, off) === '::') {
      const segs = pathBefore(M, off);
      items = segs ? resolvePath(ctx, segs, off) : null;
      mode = 'path';
    } else if (M[off - 1] === '.' && M[off - 2] !== '.') {
      const t = chainType(ctx, M, off - 1, 0, 0).type;
      const ms = t ? membersFor(t, ctx) : null;
      if (ms && ms.length) items = ms.map(e => ({ text: e.name, label: e.label }));
      else if (!word) return null;
      else items = methodNames().map(n => ({ text: n, label: '' }));
      mode = 'member';
    }
    if (!items) {
      if (!word) return null;
      const pool = [];
      for (const k of KEYWORDS) pool.push({ text: k, label: 'keyword' });
      for (const k of PRIMS) pool.push({ text: k, label: 'type' });
      for (const k of STD_TYPES) pool.push({ text: k, label: 'type' });
      for (const k of TRAITS) pool.push({ text: k, label: 'trait' });
      for (const k of MACROS) pool.push({ text: k + '!', label: 'macro' });
      for (const k of VALUES) pool.push({ text: k, label: k === 'std' || k === 'core' ? 'crate' : 'prelude' });
      const seenLocal = new Set();
      const local = src.slice(0, off) + ' ' + src.slice(off + word.length);
      for (const w of mask(local).match(/[A-Za-z_]\w+/g) || []) if (!seenLocal.has(w)) { seenLocal.add(w); pool.push({ text: w, label: '' }); }
      items = pool;
      mode = 'word';
    }

    const seen = new Set(), exact = [], loose = [];
    const lw = word.toLowerCase();
    for (const it of items) {
      if (seen.has(it.text)) continue;
      seen.add(it.text);
      if (mode === 'word' && it.text === word) continue;
      if (it.text.startsWith(word)) exact.push(it);
      else if (word && it.text.toLowerCase().includes(lw)) loose.push(it);
    }
    if (!exact.length && !loose.length) return null;
    const byLen = (a, b) => a.text.length - b.text.length || a.text.localeCompare(b.text);
    const byName = (a, b) => a.text.toLowerCase().localeCompare(b.text.toLowerCase()) || a.text.localeCompare(b.text);
    const list = (mode === 'word' ? exact.sort(byLen) : exact.sort(byName)).concat(loose.sort(byLen))
      .slice(0, mode === 'word' ? 50 : 400)
      .map(it => ({ text: it.text, label: it.label, render(el) {
        el.appendChild(document.createTextNode(it.text));
        if (it.label) { const b = document.createElement('span'); b.className = 'hk'; b.textContent = it.label; el.appendChild(b); }
      } }));
    return { list: list, from: from, to: cur };
  }

  return { hint: hint, typeAt: typeAt, parseType: parseType, mask: mask,
    membersFor: (t) => membersFor(t, null), resolvePath: (segs) => resolvePath({ M: '' }, segs, 0) };
})();
