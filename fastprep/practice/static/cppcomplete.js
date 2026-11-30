/* cppcomplete.js — C++ completion that knows what a name is.
 *
 * After `st.` it looks up how `st` was declared in the buffer (a parameter,
 * a local, a member, `auto x = vector<int>(...)`), and offers that type's
 * members only: a stack gets push/pop/top, never push_front. Indexing is
 * followed (`grid[i].` is the row type, `mp[k].` the mapped type), and so
 * are `->` on TreeNode / ListNode / iterators / smart pointers.
 *
 * After `std::` it offers the whole practical std namespace up to C++23 (what
 * g++ 15 accepts with -std=gnu++23), each with a short signature or kind.
 * Nested scopes work too: `ranges::`, `views::`, `chrono::`, `numbers::`,
 * `numeric_limits<int>::`, `string::`, `vector<int>::`, `ios::`. A plain word gets the same names
 * (`using namespace std;`), plus keywords and every name in the buffer.
 */
'use strict';

window.CppComplete = (function () {
  /* ---- tables ----------------------------------------------------------
   * A spec is a ';'-separated list. "name(args) → ret" labels the entry with
   * its own text; "name|label" sets the label; a bare "name" gets `kind`. */
  function table(kind, spec) {
    const out = [];
    for (let e of spec.split(';')) {
      e = e.trim();
      if (!e) continue;
      const bar = e.indexOf('|');
      const n = e.match(/^\w+/)[0];
      if (bar >= 0) out.push({ n: n, l: e.slice(bar + 1).trim() });
      else out.push({ n: n, l: e.indexOf('(') > 0 ? e : kind });
    }
    return out;
  }
  function merge() {                       // first label for a name wins
    const seen = new Set(), out = [];
    for (const t of arguments) for (const x of t) if (!seen.has(x.n)) { seen.add(x.n); out.push(x); }
    return out;
  }

  /* ---- members ---------------------------------------------------------- */
  const ITER = table('', 'begin() → iterator; end() → iterator; cbegin() → const_iterator; ' +
    'cend() → const_iterator; rbegin() → reverse_iterator; rend() → reverse_iterator; ' +
    'crbegin() → reverse_iterator; crend() → reverse_iterator');
  const SIZE = table('', 'size() → size_t; empty() → bool; clear(); swap(other); max_size() → size_t');
  const SEQ = merge(SIZE, ITER);
  const VEC = table('', 'push_back(x); emplace_back(args...) → T&; pop_back(); back() → T&; front() → T&; ' +
    'insert(pos, x) → iterator; emplace(pos, args...) → iterator; erase(pos[, last]) → iterator; ' +
    'resize(n[, x]); assign(n, x); at(i) → T&; append_range(r); insert_range(pos, r) → iterator; assign_range(r)');
  const ORDERED = table('', 'insert(x) → pair<iterator,bool>; emplace(args...) → pair<iterator,bool>; ' +
    'emplace_hint(hint, args...) → iterator; erase(key | it) → size_t; find(key) → iterator; ' +
    'count(key) → size_t; lower_bound(key) → iterator; upper_bound(key) → iterator; ' +
    'equal_range(key) → pair<iterator,iterator>; extract(key | it) → node_type; merge(other); ' +
    'key_comp() → compare; value_comp() → compare; contains(key) → bool; insert_range(r)');
  const MAPX = table('', 'at(key) → T&; try_emplace(key, args...) → pair<iterator,bool>; ' +
    'insert_or_assign(key, v) → pair<iterator,bool>');
  const HASHED = table('', 'insert(x) → pair<iterator,bool>; emplace(args...) → pair<iterator,bool>; ' +
    'emplace_hint(hint, args...) → iterator; erase(key | it) → size_t; find(key) → iterator; ' +
    'count(key) → size_t; equal_range(key) → pair<iterator,iterator>; extract(key | it) → node_type; ' +
    'merge(other); contains(key) → bool; insert_range(r); reserve(n); rehash(n); bucket_count() → size_t; bucket(key) → size_t; ' +
    'load_factor() → float; max_load_factor([f]) → float; hash_function() → hasher; ' +
    'begin() → iterator; end() → iterator; cbegin() → const_iterator; cend() → const_iterator');
  const STRFIND = table('', 'find(s[, pos]) → size_t (npos if none); rfind(s[, pos]) → size_t; ' +
    'find_first_of(chars[, pos]) → size_t; find_last_of(chars[, pos]) → size_t; ' +
    'find_first_not_of(chars[, pos]) → size_t; find_last_not_of(chars[, pos]) → size_t; ' +
    'compare(s) → int (<0, 0, >0); length() → size_t; at(i) → char&; front() → char&; back() → char&; ' +
    'data() → const char*; copy(dst, n[, pos]) → size_t; npos|static size_t = -1; ' +
    'starts_with(s) → bool; ends_with(s) → bool; contains(s) → bool');
  const IOS = table('', 'good() → bool; eof() → bool; fail() → bool; bad() → bool; ' +
    'clear([state]); rdstate() → iostate; setstate(state); precision([n]) → streamsize; width([n]) → streamsize; ' +
    'fill([c]) → char; setf(flags[, mask]); unsetf(flags); flags([f]); tie([os]) → ostream*; ' +
    'rdbuf() → streambuf*; imbue(loc); exceptions([mask]); swap(other)');
  const ISTREAM = table('', 'get() → int; get(c) → istream&; getline(buf, n[, delim]); ignore([n[, delim]]); ' +
    'peek() → int; unget(); putback(c); read(buf, n); gcount() → streamsize; seekg(pos); tellg() → pos; ' +
    'sync() → int; sync_with_stdio(bool)|static, ios::sync_with_stdio(false)');
  const OSTREAM = table('', 'put(c); write(buf, n); flush(); seekp(pos); tellp() → pos; ' +
    'sync_with_stdio(bool)|static, ios::sync_with_stdio(false)');
  const SSTR = table('', 'str() → string; str(s)|str(s) — reset contents');

  const MEMBERS = {
    vector: merge(VEC, table('', 'reserve(n); capacity() → size_t; data() → T*; shrink_to_fit()'), SEQ),
    deque: merge(VEC, table('', 'push_front(x); emplace_front(args...) → T&; pop_front(); shrink_to_fit(); prepend_range(r)'), SEQ),
    list: merge(table('', 'push_back(x); push_front(x); emplace_back(args...) → T&; ' +
      'emplace_front(args...) → T&; pop_back(); pop_front(); back() → T&; front() → T&; ' +
      'insert(pos, x) → iterator; emplace(pos, args...) → iterator; erase(pos[, last]) → iterator; ' +
      'resize(n[, x]); assign(n, x); remove(x); remove_if(pred); reverse(); sort([comp]); ' +
      'splice(pos, other[, it]); unique([pred]); merge(other[, comp]); append_range(r); prepend_range(r); ' +
      'insert_range(pos, r) → iterator; assign_range(r)'), SEQ),
    forward_list: merge(table('', 'push_front(x); emplace_front(args...) → T&; pop_front(); front() → T&; ' +
      'before_begin() → iterator; insert_after(pos, x) → iterator; emplace_after(pos, args...) → iterator; ' +
      'erase_after(pos[, last]) → iterator; resize(n[, x]); assign(n, x); remove(x); remove_if(pred); ' +
      'reverse(); sort([comp]); splice_after(pos, other); unique([pred]); merge(other[, comp]); ' +
      'empty() → bool; clear(); swap(other); max_size() → size_t; begin() → iterator; end() → iterator; ' +
      'cbegin() → const_iterator; cend() → const_iterator'), []),
    stack: table('', 'push(x); push_range(r); emplace(args...); pop(); top() → T&; empty() → bool; size() → size_t; swap(other)'),
    queue: table('', 'push(x); push_range(r); emplace(args...); pop(); front() → T&; back() → T&; empty() → bool; ' +
      'size() → size_t; swap(other)'),
    priority_queue: table('', 'push(x); push_range(r); emplace(args...); pop(); top() → const T& (largest by default); ' +
      'empty() → bool; size() → size_t; swap(other)'),
    set: merge(ORDERED, SEQ),
    map: merge(ORDERED, MAPX, SEQ),
    unordered_set: merge(HASHED, SIZE),
    unordered_map: merge(HASHED, MAPX, SIZE),
    string: merge(table('', 'push_back(c); pop_back(); substr(pos[, len]) → string; ' +
      'insert(pos, s) → string&; erase(pos[, len]) → string&; replace(pos, len, s) → string&; ' +
      'append(s) → string&; append_range(r) → string&; assign(s) → string&; c_str() → const char*; resize(n[, c]); reserve(n); ' +
      'capacity() → size_t; shrink_to_fit()'), STRFIND, SEQ),
    string_view: merge(table('', 'substr(pos[, len]) → string_view; remove_prefix(n); remove_suffix(n)'),
      STRFIND, SIZE.filter(x => x.n !== 'clear'), ITER),
    pair: table('', 'first|T1; second|T2; swap(other)'),
    tuple: table('', 'swap(other)|swap(other) — fields via get<i>(t)'),
    bitset: table('', 'set([i[, v]]) → bitset&; reset([i]) → bitset&; flip([i]) → bitset&; test(i) → bool; ' +
      'count() → size_t; any() → bool; none() → bool; all() → bool; size() → size_t; ' +
      'to_string() → string; to_ulong() → unsigned long; to_ullong() → unsigned long long'),
    array: merge(table('', 'fill(x); back() → T&; front() → T&; at(i) → T&; data() → T*'), SEQ),
    optional: table('', 'has_value() → bool; value() → T&; value_or(x) → T; reset(); emplace(args...) → T&; swap(other); ' +
      'and_then(f) → optional; transform(f) → optional; or_else(f) → optional'),
    expected: table('', 'has_value() → bool; value() → T&; error() → E&; value_or(x) → T; error_or(e) → E; ' +
      'and_then(f) → expected; transform(f) → expected; or_else(f) → expected; transform_error(f) → expected; ' +
      'emplace(args...) → T&; swap(other)'),
    span: table('', 'size() → size_t; size_bytes() → size_t; empty() → bool; data() → T*; front() → T&; ' +
      'back() → T&; first(n) → span; last(n) → span; subspan(off[, n]) → span; begin() → iterator; ' +
      'end() → iterator; rbegin() → reverse_iterator; rend() → reverse_iterator'),
    unique_ptr: table('', 'get() → T*; reset([p]); release() → T*; swap(other); get_deleter()'),
    shared_ptr: table('', 'get() → T*; reset([p]); use_count() → long; swap(other); owner_before(p) → bool'),
    weak_ptr: table('', 'lock() → shared_ptr<T>; expired() → bool; use_count() → long; reset(); swap(other)'),
    stringstream: merge(SSTR, ISTREAM, OSTREAM, IOS),
    istringstream: merge(SSTR, ISTREAM, IOS),
    ostringstream: merge(SSTR, OSTREAM, IOS),
    istream: merge(ISTREAM, IOS),
    ostream: merge(OSTREAM, IOS),
    complex: table('', 'real() → T; imag() → T'),
    function: table('', 'swap(other); target_type() → type_info'),
    TreeNode: table('', 'val|int; left|TreeNode*; right|TreeNode*'),
    ListNode: table('', 'val|int; next|ListNode*'),
    iterator: table('', 'first|key; second|value'),
  };
  MEMBERS.multiset = MEMBERS.set;
  MEMBERS.multimap = MEMBERS.map.filter(x => !['at', 'try_emplace', 'insert_or_assign'].includes(x.n));
  MEMBERS.unordered_multiset = MEMBERS.unordered_set;
  MEMBERS.unordered_multimap = MEMBERS.unordered_map.filter(x => !['at', 'try_emplace', 'insert_or_assign'].includes(x.n));
  MEMBERS.ifstream = MEMBERS.istream.concat(table('', 'open(path); close(); is_open() → bool'));
  MEMBERS.ofstream = MEMBERS.ostream.concat(table('', 'open(path); close(); is_open() → bool'));
  MEMBERS.fstream = MEMBERS.stringstream.filter(x => x.n !== 'str').concat(table('', 'open(path); close(); is_open() → bool'));
  MEMBERS.basic_string = MEMBERS.string;
  MEMBERS.flat_set = MEMBERS.flat_multiset = MEMBERS.set;
  MEMBERS.flat_map = MEMBERS.map.filter(x => !['extract', 'merge'].includes(x.n))
    .concat(table('', 'keys() → const key container&; values() → const mapped container&; ' +
      'extract() → containers; replace(keys, values)'));
  MEMBERS.flat_multimap = MEMBERS.flat_map.filter(x => !['at', 'try_emplace', 'insert_or_assign'].includes(x.n));
  MEMBERS.flat_set = MEMBERS.flat_set.filter(x => x.n !== 'merge');
  MEMBERS.jthread = table('', 'join(); detach(); joinable() → bool; request_stop() → bool; get_id() → id; get_stop_token() → stop_token');

  /* ---- the std namespace (C++17) ----------------------------------------- */
  const STD = merge(
    table('container', 'vector; deque; list; forward_list; array; set; multiset; map; multimap; ' +
      'unordered_set; unordered_multiset; unordered_map; unordered_multimap; ' +
      'stack|adaptor (LIFO); queue|adaptor (FIFO); priority_queue|adaptor (max-heap); ' +
      'bitset|bitset<N>; string; basic_string; string_view|view; valarray'),
    // <algorithm>
    table('', 'sort(first, last[, comp]); stable_sort(first, last[, comp]); ' +
      'partial_sort(first, mid, last[, comp]); partial_sort_copy(first, last, dfirst, dlast[, comp]); ' +
      'nth_element(first, nth, last[, comp]); is_sorted(first, last[, comp]) → bool; ' +
      'is_sorted_until(first, last[, comp]) → iterator; ' +
      'lower_bound(first, last, x[, comp]) → iterator; upper_bound(first, last, x[, comp]) → iterator; ' +
      'equal_range(first, last, x[, comp]) → pair<it,it>; binary_search(first, last, x[, comp]) → bool; ' +
      'merge(f1, l1, f2, l2, out[, comp]) → out; inplace_merge(first, mid, last[, comp]); ' +
      'includes(f1, l1, f2, l2[, comp]) → bool; set_union(f1, l1, f2, l2, out) → out; ' +
      'set_intersection(f1, l1, f2, l2, out) → out; set_difference(f1, l1, f2, l2, out) → out; ' +
      'set_symmetric_difference(f1, l1, f2, l2, out) → out; ' +
      'unique(first, last[, pred]) → new end; unique_copy(first, last, out) → out; ' +
      'remove(first, last, x) → new end; remove_if(first, last, pred) → new end; ' +
      'remove_copy(first, last, out, x) → out; remove_copy_if(first, last, out, pred) → out; ' +
      'replace(first, last, old, new); replace_if(first, last, pred, new); ' +
      'replace_copy(first, last, out, old, new) → out; replace_copy_if(first, last, out, pred, new) → out; ' +
      'rotate(first, mid, last) → iterator; rotate_copy(first, mid, last, out) → out; ' +
      'reverse(first, last); reverse_copy(first, last, out) → out; shuffle(first, last, rng); ' +
      'sample(first, last, out, n, rng) → out; ' +
      'next_permutation(first, last[, comp]) → bool; prev_permutation(first, last[, comp]) → bool; ' +
      'is_permutation(f1, l1, f2) → bool; ' +
      'transform(first, last, out, f) → out; copy(first, last, out) → out; copy_if(first, last, out, pred) → out; ' +
      'copy_n(first, n, out) → out; copy_backward(first, last, dlast) → dfirst; ' +
      'move_backward(first, last, dlast) → dfirst; ' +
      'fill(first, last, x); fill_n(out, n, x) → out; generate(first, last, gen); generate_n(out, n, gen) → out; ' +
      'count(first, last, x) → count; count_if(first, last, pred) → count; ' +
      'find(first, last, x) → iterator; find_if(first, last, pred) → iterator; ' +
      'find_if_not(first, last, pred) → iterator; find_end(f1, l1, f2, l2) → iterator; ' +
      'find_first_of(f1, l1, f2, l2) → iterator; adjacent_find(first, last[, pred]) → iterator; ' +
      'search(f1, l1, f2, l2) → iterator; search_n(first, last, n, x) → iterator; ' +
      'mismatch(f1, l1, f2) → pair<it,it>; equal(f1, l1, f2) → bool; ' +
      'lexicographical_compare(f1, l1, f2, l2) → bool; ' +
      'all_of(first, last, pred) → bool; any_of(first, last, pred) → bool; none_of(first, last, pred) → bool; ' +
      'for_each(first, last, f) → f; for_each_n(first, n, f) → iterator; ' +
      'min(a, b[, comp]) / min({...}); max(a, b[, comp]) / max({...}); minmax(a, b) → pair; ' +
      'clamp(x, lo, hi) → x; min_element(first, last[, comp]) → iterator; ' +
      'max_element(first, last[, comp]) → iterator; minmax_element(first, last) → pair<it,it>; ' +
      'partition(first, last, pred) → iterator; stable_partition(first, last, pred) → iterator; ' +
      'partition_copy(first, last, outT, outF) → pair; partition_point(first, last, pred) → iterator; ' +
      'is_partitioned(first, last, pred) → bool; ' +
      'swap(a, b); iter_swap(it1, it2); swap_ranges(f1, l1, f2) → iterator; ' +
      'make_heap(first, last[, comp]); push_heap(first, last[, comp]); pop_heap(first, last[, comp]); ' +
      'sort_heap(first, last[, comp]); is_heap(first, last[, comp]) → bool; ' +
      'is_heap_until(first, last) → iterator'),
    // <numeric>
    table('', 'accumulate(first, last, init[, op]) → T; reduce(first, last[, init[, op]]) → T; ' +
      'partial_sum(first, last, out[, op]) → out; inclusive_scan(first, last, out[, op[, init]]) → out; ' +
      'exclusive_scan(first, last, out, init[, op]) → out; adjacent_difference(first, last, out[, op]) → out; ' +
      'inner_product(f1, l1, f2, init) → T; transform_reduce(f1, l1, f2, init) → T; ' +
      'transform_inclusive_scan(first, last, out, op, f) → out; ' +
      'transform_exclusive_scan(first, last, out, init, op, f) → out; ' +
      'iota(first, last, start); gcd(a, b) → T; lcm(a, b) → T'),
    // <utility> <tuple> <functional>
    table('', 'pair|pair<T1,T2>; make_pair(a, b) → pair; tuple|tuple<Ts...>; make_tuple(a, b, ...) → tuple; ' +
      'tie(a, b, ...) → tuple<T&...>; get<i>(t)|get<i>(t) → element; forward_as_tuple(args...) → tuple; ' +
      'tuple_cat(t1, t2) → tuple; tuple_size|tuple_size<T>::value; tuple_element|tuple_element<i,T>::type; ' +
      'apply(f, tuple) → result; make_from_tuple<T>(t)|make_from_tuple<T>(t) → T; ignore|object (tie placeholder); ' +
      'move(x) → T&&; forward<T>(x)|forward<T>(x) → T&&; exchange(obj, new) → old; as_const(x) → const T&; ' +
      'declval<T>()|declval<T>() → T&&; piecewise_construct|object; in_place|object; ' +
      'integer_sequence|type; index_sequence|type; make_index_sequence<N>|make_index_sequence<N> → type; ' +
      'function|function<R(Args...)>; greater<T>|greater<T>() — comparator; less<T>|less<T>() — comparator; ' +
      'greater_equal|comparator; less_equal|comparator; equal_to|comparator; not_equal_to|comparator; ' +
      'plus|functor a+b; minus|functor a-b; multiplies|functor a*b; divides|functor a/b; modulus|functor a%b; ' +
      'negate|functor -a; logical_and|functor; logical_or|functor; logical_not|functor; bit_and|functor a&b; ' +
      'bit_or|functor a|b; bit_xor|functor a^b; bit_not|functor ~a; hash|hash<T>; ' +
      'bind(f, args...) → callable; ref(x) → reference_wrapper; cref(x) → reference_wrapper; ' +
      'reference_wrapper|type; invoke(f, args...) → result; not_fn(f) → callable; mem_fn(&C::m) → callable; ' +
      'placeholders|namespace (_1, _2, ...)'),
    // <string> <charconv>
    table('', 'to_string(x) → string; to_wstring(x) → wstring; stoi(s[, pos[, base]]) → int; ' +
      'stol(s) → long; stoll(s) → long long; stoul(s) → unsigned long; stoull(s) → unsigned long long; ' +
      'stof(s) → float; stod(s) → double; stold(s) → long double; getline(in, s[, delim]) → istream&; ' +
      'wstring|type; u16string|type; u32string|type; char_traits|type; ' +
      'from_chars(first, last, value) → from_chars_result; to_chars(first, last, value) → to_chars_result'),
    // <cmath> <cstdlib>
    table('', 'abs(x); fabs(x) → double; sqrt(x) → double; cbrt(x) → double; pow(b, e) → double; ' +
      'exp(x); exp2(x); expm1(x); log(x) → ln x; log2(x); log10(x); log1p(x); floor(x); ceil(x); round(x); ' +
      'lround(x) → long; llround(x) → long long; trunc(x); fmod(x, y); remainder(x, y); modf(x, &ip); ' +
      'hypot(x, y[, z]); sin(x); cos(x); tan(x); asin(x); acos(x); atan(x); atan2(y, x); sinh(x); cosh(x); ' +
      'tanh(x); isnan(x) → bool; isinf(x) → bool; isfinite(x) → bool; signbit(x) → bool; copysign(x, y); ' +
      'fmin(x, y); fmax(x, y); fdim(x, y); fma(x, y, z); nextafter(x, y); erf(x); tgamma(x); lgamma(x); ' +
      'frexp(x, &e); ldexp(x, e); ilogb(x) → int; logb(x); ' +
      'labs(x) → long; llabs(x) → long long; div(a, b) → div_t; rand() → int; srand(seed); exit(code); abort(); ' +
      'qsort(base, n, size, cmp); bsearch(key, base, n, size, cmp); atoi(s) → int; atol(s) → long; ' +
      'atoll(s) → long long; atof(s) → double; strtol(s, end, base) → long; strtoll(s, end, base) → long long; ' +
      'strtoull(s, end, base); strtod(s, end) → double; malloc(n) → void*; calloc(n, size) → void*; ' +
      'realloc(p, n) → void*; free(p); ' +
      // <cstring> <cstdio>
      'memset(p, byte, n); memcpy(dst, src, n); memmove(dst, src, n); memcmp(a, b, n) → int; strlen(s) → size_t; ' +
      'strcmp(a, b) → int; strncmp(a, b, n) → int; strcpy(dst, src); strncpy(dst, src, n); strcat(dst, src); ' +
      'strchr(s, c) → char*; strrchr(s, c) → char*; strstr(s, sub) → char*; strtok(s, delims) → char*; ' +
      'printf(fmt, ...); scanf(fmt, ...); sprintf(buf, fmt, ...); snprintf(buf, n, fmt, ...); ' +
      'sscanf(s, fmt, ...); puts(s); putchar(c); getchar() → int; fgets(buf, n, f); FILE|type'),
    // <cctype>
    table('', 'isdigit(c) → bool; isalpha(c) → bool; isalnum(c) → bool; isspace(c) → bool; isupper(c) → bool; ' +
      'islower(c) → bool; ispunct(c) → bool; isxdigit(c) → bool; iscntrl(c) → bool; isprint(c) → bool; ' +
      'isgraph(c) → bool; isblank(c) → bool; toupper(c) → int; tolower(c) → int'),
    // <limits> <iterator>
    table('', 'numeric_limits<T>|numeric_limits<T>::max() / min() / lowest(); ' +
      'begin(c) → iterator; end(c) → iterator; cbegin(c); cend(c); rbegin(c); rend(c); crbegin(c); crend(c); ' +
      'size(c) → size_t; empty(c) → bool; data(c) → T*; next(it[, n]) → iterator; prev(it[, n]) → iterator; ' +
      'advance(it, n); distance(first, last) → ptrdiff_t; back_inserter(c) → output it; ' +
      'front_inserter(c) → output it; inserter(c, it) → output it; istream_iterator|istream_iterator<T>(cin); ' +
      'ostream_iterator|ostream_iterator<T>(cout, sep); istreambuf_iterator|type; ' +
      'reverse_iterator|type; make_reverse_iterator(it) → reverse_iterator; move_iterator|type; ' +
      'make_move_iterator(it) → move_iterator; iterator_traits|type'),
    // <memory>
    table('', 'unique_ptr|unique_ptr<T>; shared_ptr|shared_ptr<T>; weak_ptr|weak_ptr<T>; ' +
      'make_unique<T>(args...)|make_unique<T>(args...) → unique_ptr; ' +
      'make_shared<T>(args...)|make_shared<T>(args...) → shared_ptr; allocator|type; addressof(x) → T*; ' +
      'enable_shared_from_this|type; default_delete|type; static_pointer_cast<T>(p)|static_pointer_cast<T>(p); ' +
      'dynamic_pointer_cast<T>(p)|dynamic_pointer_cast<T>(p)'),
    // <random> <chrono> <thread>
    table('', 'mt19937|engine (32-bit) — mt19937 rng(seed); mt19937_64|engine (64-bit); random_device|seed source; ' +
      'default_random_engine|engine; minstd_rand|engine; ranlux48|engine; ' +
      'uniform_int_distribution|uniform_int_distribution<T>(a, b) — inclusive; ' +
      'uniform_real_distribution|uniform_real_distribution<T>(a, b); normal_distribution|normal_distribution<T>(mean, sd); ' +
      'bernoulli_distribution|bernoulli_distribution(p); binomial_distribution|distribution; ' +
      'poisson_distribution|distribution; exponential_distribution|distribution; ' +
      'geometric_distribution|distribution; discrete_distribution|distribution; seed_seq|type; ' +
      'chrono|namespace (clocks, durations); this_thread|namespace; ' +
      'thread|type; mutex|type; lock_guard|lock_guard<mutex>; unique_lock|type; condition_variable|type; ' +
      'atomic|atomic<T>; async(f, args...) → future; future|type; promise|type'),
    // <iostream> <iomanip> <sstream> <fstream>
    table('object', 'cin|istream object; cout|ostream object; cerr|ostream object (unbuffered); clog|ostream object; ' +
      'endl|manipulator — newline + flush; ends|manipulator; flush|manipulator; ws|manipulator — skip spaces; ' +
      'ios|ios::sync_with_stdio(false); ios_base|type; istream|type; ostream|type; iostream|type; ' +
      'boolalpha|manipulator; noboolalpha|manipulator; fixed|manipulator; scientific|manipulator; ' +
      'hex|manipulator; dec|manipulator; oct|manipulator; showpoint|manipulator; noshowpoint|manipulator; ' +
      'showpos|manipulator; uppercase|manipulator; left|manipulator; right|manipulator; ' +
      'setprecision(n)|setprecision(n) — manipulator; setw(n)|setw(n) — manipulator; ' +
      'setfill(c)|setfill(c) — manipulator; setbase(b)|setbase(b) — manipulator; ' +
      'stringstream|type — ss << x, ss >> y; istringstream|type — istringstream in(s); ' +
      'ostringstream|type; ifstream|type; ofstream|type; fstream|type; streamsize|type'),
    // <optional> <variant> <any>
    table('', 'optional|optional<T>; nullopt|object — empty optional; make_optional(x) → optional; ' +
      'variant|variant<Ts...>; visit(f, v) → result; holds_alternative<T>(v)|holds_alternative<T>(v) → bool; ' +
      'get_if<T>(&v)|get_if<T>(&v) → T*; monostate|type; any|type; any_cast<T>(a)|any_cast<T>(a) → T; ' +
      'bad_optional_access|exception; bad_variant_access|exception'),
    // types
    table('type', 'size_t; ptrdiff_t; nullptr_t; byte; max_align_t; int8_t; int16_t; int32_t; int64_t; ' +
      'uint8_t; uint16_t; uint32_t; uint64_t; intmax_t; uintmax_t; intptr_t; uintptr_t; ' +
      'int_fast32_t; int_fast64_t; uint_fast32_t; uint_fast64_t; initializer_list; complex|complex<T>; ' +
      'div_t; ldiv_t; lldiv_t; regex|type; smatch|type; regex_match(s, re) → bool; regex_search(s, m, re) → bool; ' +
      'regex_replace(s, re, fmt) → string; ' +
      // <type_traits>
      'is_same|is_same<A,B>::value; is_same_v|is_same_v<A,B>; decay_t; remove_reference_t; remove_cv_t; ' +
      'enable_if; enable_if_t; conditional; conditional_t; is_integral_v; is_floating_point_v; ' +
      'is_arithmetic_v; is_signed_v; is_unsigned_v; make_signed_t; make_unsigned_t; common_type_t; ' +
      'underlying_type_t; invoke_result_t; integral_constant; true_type; false_type; ' +
      // <stdexcept>
      'exception|exception; runtime_error|exception; logic_error|exception; out_of_range|exception; ' +
      'invalid_argument|exception; overflow_error|exception; underflow_error|exception; ' +
      'length_error|exception; domain_error|exception; range_error|exception; bad_alloc|exception; ' +
      'terminate()|terminate()'),
    // C++20 / C++23
    table('', 'ranges|namespace (ranges::sort(v), ranges::to, ...); views|namespace (views::iota, filter, ...); ' +
      'numbers|namespace (pi, e, sqrt2, ...); ' +
      'flat_map|container (sorted vectors, C++23); flat_multimap|container (C++23); ' +
      'flat_set|container (sorted vector, C++23); flat_multiset|container (C++23); ' +
      'span|span<T> — view of contiguous data; mdspan|mdspan<T, extents<...>>; extents|type; dextents|type; ' +
      'format(fmt, args...) → string; format_to(out, fmt, args...) → out; vformat(fmt, args) → string; ' +
      'formatted_size(fmt, args...) → size_t; print(fmt, args...)|print("{} {}", a, b); ' +
      'println(fmt, args...)|println("{}", x) — adds newline; formatter|type; ' +
      'popcount(x) → int (set bits, unsigned); countl_zero(x) → int; countl_one(x) → int; ' +
      'countr_zero(x) → int; countr_one(x) → int; bit_width(x) → floor(log2 x)+1; bit_ceil(x) → power of 2 ≥ x; ' +
      'bit_floor(x) → power of 2 ≤ x; has_single_bit(x) → bool (power of 2); rotl(x, s); rotr(x, s); ' +
      'bit_cast<To>(x)|bit_cast<To>(x); byteswap(x); endian|enum; ' +
      'midpoint(a, b) → no-overflow mid; lerp(a, b, t); erase(c, x) → count; erase_if(c, pred) → count; ' +
      'ssize(c) → signed size; to_underlying(e) → int; unreachable(); ' +
      'expected|expected<T, E>; unexpected(e)|unexpected(e) → error value; bad_expected_access|exception; ' +
      'cmp_less(a, b) → bool (sign-safe); cmp_greater(a, b) → bool; cmp_equal(a, b) → bool; ' +
      'cmp_not_equal(a, b) → bool; cmp_less_equal(a, b) → bool; cmp_greater_equal(a, b) → bool; ' +
      'in_range<T>(x)|in_range<T>(x) → bool; shift_left(first, last, n) → iterator; ' +
      'shift_right(first, last, n) → iterator; identity|functor (returns arg); ' +
      'bind_front(f, args...) → callable; bind_back(f, args...) → callable; move_only_function|type; ' +
      'strong_ordering|type (<=> result); weak_ordering|type; partial_ordering|type; compare_three_way|functor; ' +
      'jthread|type (auto-joins); stop_token|type; stop_source|type; counting_semaphore|type; latch|type; ' +
      'barrier|type; source_location|type; generator|generator<T> (co_yield); ' +
      'same_as|concept; convertible_to|concept; integral|concept; floating_point|concept; ' +
      'signed_integral|concept; unsigned_integral|concept; totally_ordered|concept; invocable|concept; ' +
      'is_constant_evaluated() → bool; remove_cvref_t|type; type_identity_t|type')
  );
  const STD_NAMES = new Set(STD.map(x => x.n));

  /* ---- nested scopes:  chrono::  numeric_limits<int>::  vector<int>:: ---- */
  const CONT_TYPES = table('type', 'iterator; const_iterator; reverse_iterator; const_reverse_iterator; ' +
    'size_type; value_type; reference; const_reference; difference_type; pointer; allocator_type');
  const RANGE_ALGOS = table('', 'sort(r[, comp[, proj]]); stable_sort(r[, comp[, proj]]); ' +
    'partial_sort(r, mid[, comp]); nth_element(r, nth[, comp]); is_sorted(r) → bool; ' +
    'find(r, x[, proj]) → iterator; find_if(r, pred) → iterator; find_if_not(r, pred) → iterator; ' +
    'find_last(r, x) → subrange (C++23); find_last_if(r, pred) → subrange; count(r, x) → count; ' +
    'count_if(r, pred) → count; contains(r, x) → bool (C++23); contains_subrange(r, sub) → bool; ' +
    'starts_with(r, prefix) → bool; ends_with(r, suffix) → bool; ' +
    'fold_left(r, init, op) → T (C++23); fold_left_first(r, op) → optional; fold_right(r, init, op) → T; ' +
    'fold_right_last(r, op) → optional; iota(r, start) (C++23); reverse(r); rotate(r, mid); ' +
    'max(r) / max(a, b[, comp]) → T; min(r) / min(a, b[, comp]) → T; minmax(r) → {min, max}; clamp(x, lo, hi); ' +
    'max_element(r[, comp]) → iterator; min_element(r[, comp]) → iterator; minmax_element(r) → {min, max}; ' +
    'binary_search(r, x) → bool; lower_bound(r, x[, comp, proj]) → iterator; upper_bound(r, x) → iterator; ' +
    'equal_range(r, x) → subrange; unique(r) → subrange (erase it); remove(r, x) → subrange; ' +
    'remove_if(r, pred) → subrange; replace(r, old, new); replace_if(r, pred, new); fill(r, x); ' +
    'fill_n(out, n, x); generate(r, gen); copy(r, out) → result; copy_if(r, out, pred) → result; ' +
    'copy_n(first, n, out); copy_backward(r, dlast); move(r, out); transform(r, out, f) → result; ' +
    'all_of(r, pred) → bool; any_of(r, pred) → bool; none_of(r, pred) → bool; for_each(r, f); ' +
    'for_each_n(first, n, f); equal(r1, r2) → bool; mismatch(r1, r2) → {it1, it2}; search(r, sub) → subrange; ' +
    'adjacent_find(r) → iterator; lexicographical_compare(r1, r2) → bool; merge(r1, r2, out); ' +
    'includes(r1, r2) → bool; set_union(r1, r2, out); set_intersection(r1, r2, out); ' +
    'set_difference(r1, r2, out); set_symmetric_difference(r1, r2, out); ' +
    'next_permutation(r) → {it, found}; prev_permutation(r) → {it, found}; is_permutation(r1, r2) → bool; ' +
    'partition(r, pred) → subrange; stable_partition(r, pred) → subrange; partition_point(r, pred) → iterator; ' +
    'shuffle(r, rng); sample(r, out, n, rng); swap(a, b); swap_ranges(r1, r2); ' +
    'make_heap(r); push_heap(r); pop_heap(r); sort_heap(r); is_heap(r) → bool; ' +
    'to<C>()|to<vector>() — collect a view (C++23); ' +
    'begin(r) → iterator; end(r) → iterator; size(r) → size_t; ssize(r) → signed; empty(r) → bool; ' +
    'data(r) → T*; distance(r) → count; next(it[, n]); prev(it[, n]); advance(it, n); ' +
    'subrange|type; iota_view|type; less|comparator; greater|comparator; equal_to|comparator; ' +
    'range_value_t|type; iterator_t|type; range|concept; sized_range|concept; random_access_range|concept; ' +
    'views|namespace');
  const VIEWS = table('view', 'iota(a[, b])|iota(a[, b]) — a, a+1, ... b-1; filter(pred)|filter(pred); ' +
    'transform(f)|transform(f); reverse|view; take(n)|take(n); take_while(pred)|take_while(pred); ' +
    'drop(n)|drop(n); drop_while(pred)|drop_while(pred); keys|view (map keys); values|view (map values); ' +
    'elements<i>|elements<i>; enumerate|view → (index, x) (C++23); zip(r1, r2, ...)|zip(r1, r2) (C++23); ' +
    'zip_transform(f, r1, r2)|zip_transform(f, r1, r2); adjacent<N>|adjacent<N> (C++23); ' +
    'adjacent_transform<N>(f)|adjacent_transform<N>(f); pairwise|view (adjacent<2>); ' +
    'pairwise_transform(f)|pairwise_transform(f); chunk(n)|chunk(n) (C++23); chunk_by(pred)|chunk_by(pred); ' +
    'slide(n)|slide(n) (C++23); stride(n)|stride(n); split(delim)|split(delim); lazy_split(delim)|lazy_split(delim); ' +
    'join|view (flatten); join_with(sep)|join_with(sep); common|view; all|view; counted(it, n)|counted(it, n); ' +
    'single(x)|single(x); empty<T>|empty<T>; repeat(x[, n])|repeat(x[, n]); ' +
    'cartesian_product(r1, r2)|cartesian_product(r1, r2); as_const|view; as_rvalue|view; istream<T>(in)|istream<T>(cin)');
  const NUMBERS = table('constant', 'pi|π (double); e|e (double); sqrt2|√2; sqrt3|√3; inv_sqrt3|1/√3; ln2|ln 2; ' +
    'ln10|ln 10; log2e|log2 e; log10e|log10 e; inv_pi|1/π; inv_sqrtpi|1/√π; egamma|Euler γ; phi|golden ratio; ' +
    'pi_v<T>|pi_v<T>; e_v<T>|e_v<T>; sqrt2_v<T>|sqrt2_v<T>; ln2_v<T>|ln2_v<T>; phi_v<T>|phi_v<T>');
  const NESTED = {
    ranges: RANGE_ALGOS,
    views: VIEWS,
    numbers: NUMBERS,
    chrono: table('', 'steady_clock|clock (monotonic) — steady_clock::now(); system_clock|clock (wall); ' +
      'high_resolution_clock|clock; duration|duration<Rep, Period>; time_point|time_point<Clock>; ' +
      'duration_cast<D>(d)|duration_cast<D>(d) → D; time_point_cast<D>(t)|time_point_cast<D>(t); ' +
      'nanoseconds|duration; microseconds|duration; milliseconds|duration; seconds|duration; ' +
      'minutes|duration; hours|duration; floor<D>(d)|floor<D>(d); ceil<D>(d)|ceil<D>(d); ' +
      'round<D>(d)|round<D>(d); abs(d) → duration; days|duration (C++20); weeks|duration; ' +
      'months|duration; years|duration; year_month_day|type; sys_days|type; treat_as_floating_point|type; duration_values|type'),
    steady_clock: table('', 'now() → time_point; time_point|type; duration|type; rep|type; period|type; is_steady|static bool'),
    numeric_limits: table('', 'max() → T; min() → T (smallest > 0 for floats); lowest() → T; ' +
      'infinity() → T; quiet_NaN() → T; signaling_NaN() → T; epsilon() → T; denorm_min() → T; ' +
      'round_error() → T; digits|static int; digits10|static int; max_digits10|static int; ' +
      'is_signed|static bool; is_integer|static bool; is_exact|static bool; has_infinity|static bool; ' +
      'has_quiet_NaN|static bool; radix|static int; min_exponent|static int; max_exponent|static int; ' +
      'is_specialized|static bool'),
    ios: table('', 'sync_with_stdio(bool) → bool|static — ios::sync_with_stdio(false); ' +
      'fixed|fmtflag; scientific|fmtflag; hex|fmtflag; dec|fmtflag; oct|fmtflag; boolalpha|fmtflag; ' +
      'showpoint|fmtflag; left|fmtflag; right|fmtflag; floatfield|fmtflag; basefield|fmtflag; ' +
      'app|openmode; binary|openmode; in|openmode; out|openmode; trunc|openmode; ate|openmode; ' +
      'goodbit|iostate; eofbit|iostate; failbit|iostate; badbit|iostate; beg|seekdir; cur|seekdir; end|seekdir'),
    placeholders: table('placeholder', '_1; _2; _3; _4; _5'),
    this_thread: table('', 'sleep_for(duration); sleep_until(time_point); yield(); get_id() → thread::id'),
    string: merge(table('', 'npos|static size_t = -1 (find failed)'), CONT_TYPES),
    string_view: merge(table('', 'npos|static size_t = -1 (find failed)'), CONT_TYPES),
    map: merge(table('type', 'key_type; mapped_type; key_compare; node_type'), CONT_TYPES),
    set: merge(table('type', 'key_type; key_compare; node_type'), CONT_TYPES),
    unordered_map: merge(table('type', 'key_type; mapped_type; hasher; key_equal; node_type; local_iterator'), CONT_TYPES),
    unordered_set: merge(table('type', 'key_type; hasher; key_equal; node_type; local_iterator'), CONT_TYPES),
    stack: table('type', 'value_type; size_type; container_type; reference; const_reference'),
    tuple: [],
    pair: table('type', 'first_type; second_type'),
  };
  NESTED.system_clock = NESTED.high_resolution_clock = NESTED.steady_clock;
  NESTED.ios_base = NESTED.ios;
  NESTED.queue = NESTED.stack;
  NESTED.priority_queue = merge(NESTED.stack, table('type', 'value_compare'));
  NESTED.multimap = NESTED.flat_map = NESTED.flat_multimap = NESTED.map;
  NESTED.multiset = NESTED.flat_set = NESTED.flat_multiset = NESTED.set;
  NESTED.unordered_multimap = NESTED.unordered_map; NESTED.unordered_multiset = NESTED.unordered_set;
  for (const c of ['vector', 'deque', 'list', 'forward_list', 'array', 'basic_string', 'span']) NESTED[c] = CONT_TYPES;

  const KEYWORDS = ('alignas alignof asm auto bool break case catch char char16_t char32_t class const ' +
    'const_cast constexpr continue decltype default delete do double dynamic_cast else enum explicit ' +
    'export extern false final float for friend goto if inline int long mutable namespace new noexcept ' +
    'nullptr operator override private protected public register reinterpret_cast return short signed ' +
    'sizeof static static_assert static_cast struct switch template this thread_local throw true try ' +
    'typedef typeid typename union unsigned using virtual void volatile wchar_t while ' +
    'char8_t concept consteval constinit co_await co_return co_yield requires').split(' ')
    .map(n => ({ n: n, l: 'keyword' }));
  // Not in std:: but always there with bits/stdc++.h.
  const GLOBALS = table('', 'INT_MAX|macro 2147483647; INT_MIN|macro; LLONG_MAX|macro; LLONG_MIN|macro; ' +
    'LONG_MAX|macro; LONG_MIN|macro; UINT_MAX|macro; ULLONG_MAX|macro; SHRT_MAX|macro; CHAR_BIT|macro; ' +
    'DBL_MAX|macro; DBL_MIN|macro; FLT_MAX|macro; LDBL_MAX|macro; EOF|macro; NULL|macro; ' +
    'M_PI|macro 3.14159...; M_E|macro; RAND_MAX|macro; ' +
    '__builtin_popcount(x) → int (set bits); __builtin_popcountll(x) → int; __builtin_clz(x) → int (lead 0s); ' +
    '__builtin_clzll(x) → int; __builtin_ctz(x) → int (trail 0s); __builtin_ctzll(x) → int; ' +
    '__builtin_ffs(x) → int; __builtin_parity(x) → int; __gcd(a, b) → T; __lg(x) → floor(log2 x)');

  /* ---- types ---------------------------------------------------------- */
  // Split "map<string, vector<int>>" into {name: "map", args: ["string", "vector<int>"]}.
  function parseType(t) {
    t = (t || '').replace(/\bstd::/g, '').replace(/\bconst\b/g, '').trim();
    const lt = t.indexOf('<');
    if (lt < 0) return { name: t.replace(/[&*\s]/g, ''), args: [], ptr: /\*/.test(t) };
    const name = t.slice(0, lt).trim();
    const inner = t.slice(lt + 1, t.lastIndexOf('>'));
    const args = [];
    let depth = 0, cur = '';
    for (const ch of inner) {
      if (ch === '<') depth++;
      if (ch === '>') depth--;
      if (ch === ',' && depth === 0) { args.push(cur.trim()); cur = ''; continue; }
      cur += ch;
    }
    if (cur.trim()) args.push(cur.trim());
    return { name: name, args: args, ptr: /\*\s*$/.test(t) };
  }

  // What indexing one level into a value of this type gives.
  function indexInto(t) {
    const p = parseType(t);
    if (['vector', 'deque', 'array'].includes(p.name)) return p.args[0] || '';
    if (['map', 'unordered_map'].includes(p.name)) return p.args[1] || '';
    if (['string', 'string_view'].includes(p.name)) return 'char';
    return '';
  }
  // What `.front()`, `.top()`, `*it` etc. give - used for chained calls.
  function elementOf(t) {
    const p = parseType(t);
    if (['map', 'unordered_map', 'multimap', 'unordered_multimap'].includes(p.name)) return 'pair<' + p.args.join(',') + '>';
    if (['string', 'string_view'].includes(p.name)) return 'char';
    return p.args[0] || '';
  }

  const TYPE_RE = '((?:const\\s+)?(?:std::)?[A-Za-z_]\\w*(?:\\s*<[^;(){}]*>)?)\\s*[&*]*\\s*';
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  const ITER_FNS = /^(?:find|begin|end|cbegin|cend|rbegin|rend|lower_bound|upper_bound|insert|erase|emplace_hint|prev|next)$/;

  // Find how `name` was declared, looking at the text before the cursor first.
  function declaredType(text, name) {
    const re = new RegExp(TYPE_RE + '\\b' + escapeRe(name) + '\\b\\s*(?=[;=,(){\\[:])', 'g');
    let m, best = '';
    while ((m = re.exec(text))) {
      const t = m[1].trim();
      const head = parseType(t).name;
      if (['return', 'else', 'case', 'new', 'delete', 'throw', 'using', 'namespace'].includes(head)) continue;
      if (head === 'auto') {
        // auto x = vector<int>(n)  /  auto x = make_pair(..)  /  auto it = m.find(k)  /  auto x = other
        const rest = text.slice(m.index + m[0].length);
        const rhs = (rest.match(/^\s*=\s*([^;]+)/) || [])[1] || '';
        const ctor = rhs.match(/^\s*((?:std::)?[A-Za-z_]\w*\s*(?:<[^;(){}]*>)?)\s*[({]/);
        if (ctor && MEMBERS[parseType(ctor[1]).name]) { best = ctor[1]; continue; }
        if (/^\s*(?:std::)?make_pair\b/.test(rhs)) { best = 'pair<auto,auto>'; continue; }
        const call = rhs.match(/^\s*([A-Za-z_]\w*)\s*\.\s*([A-Za-z_]\w*)\s*\(/);
        if (call && call[1] !== name && ITER_FNS.test(call[2])) {
          const ct = declaredType(text.slice(0, m.index), call[1]);
          if (ct && MEMBERS[parseType(ct).name]) best = 'iterator<' + elementOf(ct) + '>';
          continue;
        }
        const other = rhs.match(/^\s*([A-Za-z_]\w*)\s*$/);
        if (other && other[1] !== name) { const t2 = declaredType(text, other[1]); if (t2) best = t2; }
        continue;
      }
      best = t;
    }
    // range-for: for (auto& x : container)
    const rf = new RegExp('for\\s*\\(\\s*(?:const\\s+)?auto\\s*[&*]*\\s*' + escapeRe(name) + '\\s*:\\s*([A-Za-z_]\\w*)', 'g');
    while ((m = rf.exec(text))) {
      const ct = declaredType(text.slice(0, m.index), m[1]);
      if (ct) best = elementOf(ct);
    }
    if (!best && /^(cin|cout|cerr|clog)$/.test(name)) best = name === 'cin' ? 'istream' : 'ostream';
    return best;
  }

  // The type of the expression just before a `.` or `->` at `end`.
  function receiverType(text, end) {
    // walk back over  name [..] [..] . name() ...  keeping only simple shapes
    const before = text.slice(0, end);
    const m = before.match(/([A-Za-z_]\w*)((?:\s*\[[^\[\]]*\])*)((?:\s*(?:\.|->)\s*[A-Za-z_]\w*\s*(?:\(\s*\))?)*)\s*$/);
    if (!m) return '';
    let t = declaredType(text, m[1]);
    if (!t) return '';
    const idx = (m[2].match(/\[/g) || []).length;
    for (let k = 0; k < idx; k++) t = indexInto(t);
    // follow members like  .first  .front()  .top()  ->left  .value()
    const steps = m[3].match(/[A-Za-z_]\w*\s*(\(\s*\))?/g) || [];
    for (const s of steps) {
      const nm = s.replace(/[\s()]/g, '');
      const p = parseType(t);
      if (p.name === 'pair') t = nm === 'first' ? p.args[0] : nm === 'second' ? p.args[1] : '';
      else if (p.name === 'iterator' && p.args.length) {
        const e = parseType(p.args[0]);
        t = e.name === 'pair' ? (nm === 'first' ? e.args[0] : nm === 'second' ? e.args[1] : '') : '';
      }
      else if (['front', 'back', 'top', 'at'].includes(nm)) t = elementOf(t);
      else if (['optional', 'unique_ptr', 'shared_ptr'].includes(p.name) && ['value', 'get'].includes(nm)) t = p.args[0] || '';
      else if (['substr', 'str'].includes(nm) && /string|stream/.test(p.name)) t = 'string';
      else if (p.name === 'TreeNode' && ['left', 'right'].includes(nm)) t = 'TreeNode*';
      else if (p.name === 'ListNode' && nm === 'next') t = 'ListNode*';
      else t = '';
      if (!t) return '';
    }
    return t;
  }

  function membersFor(t, arrow) {
    const p = parseType(t);
    // `->` through a smart pointer / optional / iterator reaches the element
    if (arrow && ['unique_ptr', 'shared_ptr', 'optional'].includes(p.name) && p.args[0]) return membersFor(p.args[0], false);
    if (p.name === 'iterator' && p.args.length) {
      const e = parseType(p.args[0]);
      return e.name === 'pair' ? MEMBERS.iterator : (MEMBERS[e.name] || null);
    }
    return MEMBERS[p.name] || null;
  }

  // The scope named just before a trailing `::` - "" for `::`/`std::`,
  // else e.g. "chrono", "numeric_limits<int>", "vector<int>".
  function qualifierBefore(s) {
    s = s.replace(/::\s*$/, '').replace(/\s+$/, '');
    let i = s.length;
    if (s.charAt(i - 1) === '>') {
      let depth = 0;
      for (i = s.length - 1; i >= 0; i--) {
        const ch = s.charAt(i);
        if (ch === '>') depth++;
        else if (ch === '<' && --depth === 0) break;
      }
      if (i < 0) return null;
      while (i > 0 && /\s/.test(s.charAt(i - 1))) i--;
    }
    let j = i;
    while (j > 0 && /\w/.test(s.charAt(j - 1))) j--;
    const seg = s.slice(j).trim();
    if (!seg) return '';
    return seg === 'std' ? '' : seg;
  }

  /* ---- the hint function ---------------------------------------------- */
  function hint(cm) {
    const cur = cm.getCursor(), line = cm.getLine(cur.line);
    let start = cur.ch;
    while (start && /\w/.test(line.charAt(start - 1))) start--;
    const word = line.slice(start, cur.ch);
    const from = CodeMirror.Pos(cur.line, start);
    const text = cm.getValue();
    const offset = cm.indexFromPos(from);
    const before = line.slice(0, start);

    let pool = null, mode = 'scoped';
    const dot = before.match(/(\.|->)\s*$/);
    if (dot) {
      const t = receiverType(text, offset - dot[0].length);
      pool = t ? membersFor(t, dot[1] === '->') : null;
      if (!pool && !word) return null;            // unknown type: say nothing rather than guess
    } else if (/::\s*$/.test(before)) {
      const q = qualifierBefore(before);
      if (q === '') pool = STD;
      else if (q) {
        const base = parseType(q).name;
        if (NESTED[base]) pool = NESTED[base];
      }
      if (!pool && !word) return null;            // someone's own class: fall through to plain words
    }
    if (!pool) {
      if (!word) return null;
      const local = (text.match(/[A-Za-z_]\w+/g) || [])
        .filter(w => !STD_NAMES.has(w)).map(w => ({ n: w, l: '', local: true }));
      pool = KEYWORDS.concat(STD, GLOBALS, local);
      mode = 'plain';
    }
    const seen = new Set(), exact = [], loose = [];
    const lw = word.toLowerCase();
    for (const x of pool) {
      const w = x.n;
      if (seen.has(w) || (w === word && x.local)) continue;
      seen.add(w);
      if (w.startsWith(word)) exact.push(x);
      else if (word && w.toLowerCase().includes(lw)) loose.push(x);
    }
    if (!exact.length && !loose.length) return null;
    const alpha = (a, b) => a.n.localeCompare(b.n);
    const byLen = (a, b) => a.n.length - b.n.length || (b.local ? 1 : 0) - (a.local ? 1 : 0) || alpha(a, b);
    let list = (mode === 'plain' ? exact.sort(byLen) : exact.sort(alpha)).concat(loose.sort(byLen));
    if (mode === 'plain') list = list.slice(0, 50);   // after std:: / a dot: everything, scrollable
    return {
      list: list.map(x => ({ text: x.n, render(el) {
        el.appendChild(document.createTextNode(x.n));
        if (x.l) { const b = document.createElement('span'); b.className = 'hk'; b.textContent = x.l; el.appendChild(b); }
      } })),
      from: from, to: cur,
    };
  }

  return { hint: hint, declaredType: declaredType, receiverType: receiverType, parseType: parseType };
})();
