/* javacomplete.js — Java completion that knows what a name is.
 *
 * After `x.` it works out the type of the expression before the dot: how a
 * name was declared in the buffer (parameter, local, field, for-each
 * variable, `var q = new ArrayDeque<int[]>()`), then follows indexing
 * (`grid[i].`), fields (`node.left.`) and calls through their return types
 * (`map.get(k).`, `sb.append(c).`, `Arrays.stream(a).boxed().`). It offers
 * only that type's members, each labelled with a short signature such as
 * `getOrDefault(key, def) → Integer` (type variables filled in from the
 * declaration). After a class name (`Math.`, `Integer.`, `Collectors.`) it
 * offers that class's static members. Anywhere else it offers keywords,
 * types and every name already in the buffer.
 *
 * The member set is JDK 25 (sequenced collections, Math.clamp, Gatherers,
 * StringBuilder.repeat, IO.println ...). Lambda parameters get their type
 * from the call they are passed to (`list.forEach(x -> x.`, the comparator
 * of `Arrays.sort(grid, (a, b) -> ...)` or `new PriorityQueue<int[]>(...)`).
 *
 * Member data is written as `name(params) => Ret` or `NAME: Type`; return
 * types drive both the label and chained-call resolution.
 */
'use strict';

window.JavaComplete = (function () {
  const ARROW = ' → ';

  /* ---- member data ---------------------------------------------------- */
  function parseMembers(src) {
    const out = [];
    for (let line of src.split('\n')) {
      line = line.trim();
      if (!line) continue;
      let m = line.match(/^([\w$]+)\((.*)\)\s*=>\s*(.+)$/);
      if (m) { out.push({ name: m[1], params: m[2], ret: m[3].trim(), field: false }); continue; }
      m = line.match(/^([\w$]+)\s*:\s*(.+)$/);
      if (m) { out.push({ name: m[1], params: '', ret: m[2].trim(), field: true }); continue; }
      throw new Error('javacomplete: bad member line: ' + line);
    }
    return out;
  }

  const DEFS = {};      // instance types: {params, parents, members}
  const STATICS = {};   // class name -> static members
  function def(name, params, parents, src) {
    DEFS[name] = { params: params ? params.split(',') : [], parents: parents, members: parseMembers(src) };
  }
  function stat(name, src) { STATICS[name] = parseMembers(src); }

  def('Object', '', [], `
    equals(o) => boolean
    hashCode() => int
    toString() => String
    getClass() => Class<?>`);

  def('Collection', 'E', ['Object'], `
    add(e) => boolean
    addAll(c) => boolean
    remove(o) => boolean
    removeAll(c) => boolean
    retainAll(c) => boolean
    removeIf(x -> cond) => boolean
    contains(o) => boolean
    containsAll(c) => boolean
    isEmpty() => boolean
    size() => int
    clear() => void
    stream() => Stream<E>
    parallelStream() => Stream<E>
    iterator() => Iterator<E>
    forEach(x -> ...) => void
    toArray() => Object[]
    toArray(arr) => T[]`);

  def('SequencedCollection', 'E', ['Collection<E>'], `
    addFirst(e) => void
    addLast(e) => void
    getFirst() => E
    getLast() => E
    removeFirst() => E
    removeLast() => E
    reversed() => SequencedCollection<E>`);
  def('SequencedSet', 'E', ['Set<E>', 'SequencedCollection<E>'], `
    reversed() => SequencedSet<E>`);
  def('List', 'E', ['SequencedCollection<E>'], `
    reversed() => List<E>
    get(index) => E
    set(index, e) => E
    add(e) => boolean
    add(index, e) => void
    addAll(index, c) => boolean
    remove(index) => E
    remove(o) => boolean
    indexOf(o) => int
    lastIndexOf(o) => int
    subList(from, to) => List<E>
    sort(cmp) => void
    replaceAll(x -> y) => void
    listIterator() => ListIterator<E>`);
  def('ArrayList', 'E', ['List<E>'], `
    ensureCapacity(n) => void
    trimToSize() => void
    clone() => Object`);
  def('LinkedList', 'E', ['List<E>', 'Deque<E>'], ``);

  def('Queue', 'E', ['Collection<E>'], `
    offer(e) => boolean
    poll() => E
    peek() => E
    element() => E
    remove() => E`);
  def('Deque', 'E', ['Queue<E>', 'SequencedCollection<E>'], `
    reversed() => Deque<E>
    addFirst(e) => void
    addLast(e) => void
    offerFirst(e) => boolean
    offerLast(e) => boolean
    removeFirst() => E
    removeLast() => E
    pollFirst() => E
    pollLast() => E
    getFirst() => E
    getLast() => E
    peekFirst() => E
    peekLast() => E
    push(e) => void
    pop() => E
    descendingIterator() => Iterator<E>
    removeFirstOccurrence(o) => boolean
    removeLastOccurrence(o) => boolean`);
  def('ArrayDeque', 'E', ['Deque<E>'], `
    clone() => ArrayDeque<E>`);
  def('PriorityQueue', 'E', ['Queue<E>'], `
    comparator() => Comparator<E>`);
  def('Stack', 'E', ['List<E>'], `
    push(item) => E
    pop() => E
    peek() => E
    empty() => boolean
    search(o) => int
    firstElement() => E
    lastElement() => E`);

  def('Set', 'E', ['Collection<E>'], ``);
  def('HashSet', 'E', ['Set<E>'], `
    clone() => Object`);
  def('LinkedHashSet', 'E', ['SequencedSet<E>'], ``);
  def('NavigableSet', 'E', ['SequencedSet<E>'], `
    reversed() => NavigableSet<E>
    addFirst(e) => void (unsupported)
    addLast(e) => void (unsupported)
    first() => E
    last() => E
    floor(e) => E
    ceiling(e) => E
    higher(e) => E
    lower(e) => E
    pollFirst() => E
    pollLast() => E
    headSet(to[, incl]) => NavigableSet<E>
    tailSet(from[, incl]) => NavigableSet<E>
    subSet(from, to) => NavigableSet<E>
    descendingSet() => NavigableSet<E>
    descendingIterator() => Iterator<E>
    comparator() => Comparator<E>`);
  def('TreeSet', 'E', ['NavigableSet<E>'], `
    clone() => Object`);

  def('Map', 'K,V', ['Object'], `
    get(key) => V
    put(key, value) => V
    getOrDefault(key, def) => V
    containsKey(key) => boolean
    containsValue(value) => boolean
    remove(key) => V
    remove(key, value) => boolean
    putIfAbsent(key, value) => V
    computeIfAbsent(key, k -> v) => V
    computeIfPresent(key, (k, v) -> v) => V
    compute(key, (k, v) -> v) => V
    merge(key, value, Integer::sum) => V
    keySet() => Set<K>
    values() => Collection<V>
    entrySet() => Set<Map.Entry<K,V>>
    size() => int
    isEmpty() => boolean
    clear() => void
    putAll(m) => void
    forEach((k, v) -> ...) => void
    replace(key, value) => V
    replaceAll((k, v) -> v) => void`);
  def('HashMap', 'K,V', ['Map<K,V>'], `
    clone() => Object`);
  def('SequencedMap', 'K,V', ['Map<K,V>'], `
    firstEntry() => Map.Entry<K,V>
    lastEntry() => Map.Entry<K,V>
    pollFirstEntry() => Map.Entry<K,V>
    pollLastEntry() => Map.Entry<K,V>
    putFirst(key, value) => V
    putLast(key, value) => V
    reversed() => SequencedMap<K,V>
    sequencedKeySet() => SequencedSet<K>
    sequencedValues() => SequencedCollection<V>
    sequencedEntrySet() => SequencedSet<Map.Entry<K,V>>`);
  def('LinkedHashMap', 'K,V', ['SequencedMap<K,V>'], ``);
  def('NavigableMap', 'K,V', ['SequencedMap<K,V>'], `
    reversed() => NavigableMap<K,V>
    putFirst(key, value) => V (unsupported)
    putLast(key, value) => V (unsupported)
    firstKey() => K
    lastKey() => K
    floorKey(key) => K
    ceilingKey(key) => K
    higherKey(key) => K
    lowerKey(key) => K
    firstEntry() => Map.Entry<K,V>
    lastEntry() => Map.Entry<K,V>
    floorEntry(key) => Map.Entry<K,V>
    ceilingEntry(key) => Map.Entry<K,V>
    higherEntry(key) => Map.Entry<K,V>
    lowerEntry(key) => Map.Entry<K,V>
    pollFirstEntry() => Map.Entry<K,V>
    pollLastEntry() => Map.Entry<K,V>
    headMap(to[, incl]) => NavigableMap<K,V>
    tailMap(from[, incl]) => NavigableMap<K,V>
    subMap(from, to) => NavigableMap<K,V>
    descendingMap() => NavigableMap<K,V>
    navigableKeySet() => NavigableSet<K>
    descendingKeySet() => NavigableSet<K>
    comparator() => Comparator<K>`);
  def('TreeMap', 'K,V', ['NavigableMap<K,V>'], `
    clone() => Object`);
  def('Map.Entry', 'K,V', ['Object'], `
    getKey() => K
    getValue() => V
    setValue(value) => V`);

  def('Iterator', 'E', ['Object'], `
    hasNext() => boolean
    next() => E
    remove() => void
    forEachRemaining(x -> ...) => void`);
  def('ListIterator', 'E', ['Iterator<E>'], `
    hasPrevious() => boolean
    previous() => E
    nextIndex() => int
    previousIndex() => int
    set(e) => void
    add(e) => void`);

  def('BitSet', '', ['Object'], `
    set(i[, to]) => void
    clear(i) => void
    get(i) => boolean
    flip(i) => void
    cardinality() => int
    nextSetBit(from) => int
    nextClearBit(from) => int
    previousSetBit(from) => int
    length() => int
    size() => int
    isEmpty() => boolean
    and(set) => void
    or(set) => void
    xor(set) => void
    andNot(set) => void
    intersects(set) => boolean
    stream() => IntStream
    toLongArray() => long[]
    clone() => Object`);

  def('String', '', ['Object'], `
    length() => int
    charAt(i) => char
    substring(begin[, end]) => String
    indexOf(str[, from]) => int
    indexOf(ch, from, to) => int
    lastIndexOf(str[, from]) => int
    contains(s) => boolean
    startsWith(prefix) => boolean
    endsWith(suffix) => boolean
    equals(o) => boolean
    equalsIgnoreCase(s) => boolean
    compareTo(s) => int
    compareToIgnoreCase(s) => int
    isEmpty() => boolean
    isBlank() => boolean
    toCharArray() => char[]
    toUpperCase() => String
    toLowerCase() => String
    trim() => String
    strip() => String
    stripLeading() => String
    stripTrailing() => String
    split(regex[, limit]) => String[]
    splitWithDelimiters(regex, limit) => String[]
    formatted(args...) => String
    stripIndent() => String
    replace(old, new) => String
    replaceAll(regex, s) => String
    replaceFirst(regex, s) => String
    matches(regex) => boolean
    chars() => IntStream
    lines() => Stream<String>
    repeat(n) => String
    concat(s) => String
    codePointAt(i) => int
    getBytes() => byte[]
    intern() => String
    subSequence(begin, end) => CharSequence`);
  def('StringBuilder', '', ['Object'], `
    append(x) => StringBuilder
    repeat(x, count) => StringBuilder
    insert(i, x) => StringBuilder
    reverse() => StringBuilder
    deleteCharAt(i) => StringBuilder
    delete(start, end) => StringBuilder
    replace(start, end, s) => StringBuilder
    setCharAt(i, c) => void
    charAt(i) => char
    length() => int
    setLength(n) => void
    toString() => String
    indexOf(s[, from]) => int
    lastIndexOf(s[, from]) => int
    substring(start[, end]) => String
    isEmpty() => boolean
    capacity() => int
    chars() => IntStream
    compareTo(sb) => int`);

  def('Integer', '', ['Object'], `
    intValue() => int
    longValue() => long
    doubleValue() => double
    compareTo(o) => int`);
  def('Long', '', ['Object'], `
    longValue() => long
    intValue() => int
    doubleValue() => double
    compareTo(o) => int`);
  def('Double', '', ['Object'], `
    doubleValue() => double
    intValue() => int
    longValue() => long
    isNaN() => boolean
    isInfinite() => boolean
    compareTo(o) => int`);
  def('Character', '', ['Object'], `
    charValue() => char
    compareTo(c) => int`);
  def('Boolean', '', ['Object'], `
    booleanValue() => boolean
    compareTo(b) => int`);

  def('BigInteger', '', ['Object'], `
    add(v) => BigInteger
    subtract(v) => BigInteger
    multiply(v) => BigInteger
    divide(v) => BigInteger
    mod(m) => BigInteger
    remainder(v) => BigInteger
    pow(n) => BigInteger
    modPow(e, m) => BigInteger
    modInverse(m) => BigInteger
    gcd(v) => BigInteger
    abs() => BigInteger
    negate() => BigInteger
    sqrt() => BigInteger
    min(v) => BigInteger
    max(v) => BigInteger
    signum() => int
    compareTo(v) => int
    intValue() => int
    longValue() => long
    toString([radix]) => String
    bitCount() => int
    bitLength() => int
    testBit(n) => boolean
    shiftLeft(n) => BigInteger
    shiftRight(n) => BigInteger`);
  def('BigDecimal', '', ['Object'], `
    add(v) => BigDecimal
    subtract(v) => BigDecimal
    multiply(v) => BigDecimal
    divide(v[, scale, mode]) => BigDecimal
    setScale(n, mode) => BigDecimal
    abs() => BigDecimal
    negate() => BigDecimal
    compareTo(v) => int
    signum() => int
    scale() => int
    intValue() => int
    longValue() => long
    doubleValue() => double
    toPlainString() => String`);

  def('Optional', 'T', ['Object'], `
    get() => T
    isPresent() => boolean
    isEmpty() => boolean
    orElse(other) => T
    orElseGet(() -> v) => T
    orElseThrow() => T
    ifPresent(x -> ...) => void
    ifPresentOrElse(x -> ..., () -> ...) => void
    map(f) => Optional<?>
    filter(pred) => Optional<T>
    flatMap(f) => Optional<?>`);
  [['OptionalInt', 'int', 'Int'], ['OptionalLong', 'long', 'Long'], ['OptionalDouble', 'double', 'Double']]
    .forEach(([n, p, s]) => def(n, '', ['Object'], `
    getAs${s}() => ${p}
    isPresent() => boolean
    isEmpty() => boolean
    orElse(other) => ${p}
    orElseGet(() -> v) => ${p}
    orElseThrow() => ${p}
    ifPresent(x -> ...) => void`));
  [['IntSummaryStatistics', 'int', 'long'], ['LongSummaryStatistics', 'long', 'long'],
    ['DoubleSummaryStatistics', 'double', 'double']].forEach(([n, p, s]) => def(n, '', ['Object'], `
    getMin() => ${p}
    getMax() => ${p}
    getSum() => ${s}
    getAverage() => double
    getCount() => long`));

  def('Stream', 'T', ['Object'], `
    filter(x -> cond) => Stream<T>
    map(x -> y) => Stream<?>
    mapToInt(x -> int) => IntStream
    mapToLong(x -> long) => LongStream
    mapToDouble(x -> double) => DoubleStream
    flatMap(x -> stream) => Stream<?>
    mapMulti((x, sink) -> ...) => Stream<?>
    gather(Gatherers.windowFixed(k)) => Stream<?>
    distinct() => Stream<T>
    sorted([cmp]) => Stream<T>
    peek(x -> ...) => Stream<T>
    limit(n) => Stream<T>
    skip(n) => Stream<T>
    takeWhile(x -> cond) => Stream<T>
    dropWhile(x -> cond) => Stream<T>
    forEach(x -> ...) => void
    forEachOrdered(x -> ...) => void
    toArray([String[]::new]) => Object[]
    reduce(identity, (a, b) -> c) => T
    collect(Collectors.toList()) => R
    toList() => List<T>
    count() => long
    min(cmp) => Optional<T>
    max(cmp) => Optional<T>
    anyMatch(x -> cond) => boolean
    allMatch(x -> cond) => boolean
    noneMatch(x -> cond) => boolean
    findFirst() => Optional<T>
    findAny() => Optional<T>
    iterator() => Iterator<T>
    parallel() => Stream<T>
    sequential() => Stream<T>`);
  // IntStream / LongStream / DoubleStream share a shape.
  [['IntStream', 'int', 'Integer', 'OptionalInt', 'IntSummaryStatistics', 'int',
    ['mapToLong(x -> long) => LongStream', 'mapToDouble(x -> double) => DoubleStream',
      'asLongStream() => LongStream', 'asDoubleStream() => DoubleStream']],
  ['LongStream', 'long', 'Long', 'OptionalLong', 'LongSummaryStatistics', 'long',
    ['mapToInt(x -> int) => IntStream', 'mapToDouble(x -> double) => DoubleStream',
      'asDoubleStream() => DoubleStream']],
  ['DoubleStream', 'double', 'Double', 'OptionalDouble', 'DoubleSummaryStatistics', 'double',
    ['mapToInt(x -> int) => IntStream', 'mapToLong(x -> long) => LongStream']],
  ].forEach(([S, p, B, O, SS, sum, extra]) => def(S, '', ['Object'], `
    filter(x -> cond) => ${S}
    map(x -> ${p}) => ${S}
    mapToObj(x -> obj) => Stream<?>
    flatMap(x -> ${S}) => ${S}
    mapMulti((x, sink) -> ...) => ${S}
    boxed() => Stream<${B}>
    distinct() => ${S}
    sorted() => ${S}
    peek(x -> ...) => ${S}
    limit(n) => ${S}
    skip(n) => ${S}
    takeWhile(x -> cond) => ${S}
    dropWhile(x -> cond) => ${S}
    forEach(x -> ...) => void
    forEachOrdered(x -> ...) => void
    toArray() => ${p}[]
    reduce(identity, (a, b) -> c) => ${p}
    sum() => ${sum}
    average() => OptionalDouble
    min() => ${O}
    max() => ${O}
    count() => long
    summaryStatistics() => ${SS}
    anyMatch(x -> cond) => boolean
    allMatch(x -> cond) => boolean
    noneMatch(x -> cond) => boolean
    findFirst() => ${O}
    findAny() => ${O}
    collect(supplier, acc, combiner) => R
    parallel() => ${S}
    sequential() => ${S}
    ${extra.join('\n')}`));

  def('Comparator', 'T', ['Object'], `
    compare(a, b) => int
    reversed() => Comparator<T>
    thenComparing(x -> key) => Comparator<T>
    thenComparingInt(x -> int) => Comparator<T>
    thenComparingLong(x -> long) => Comparator<T>
    thenComparingDouble(x -> double) => Comparator<T>`);
  def('PrintStream', '', ['Object'], `
    println(x) => void
    print(x) => void
    printf(fmt, args...) => PrintStream
    flush() => void`);
  def('TreeNode', '', ['Object'], `
    val: int
    left: TreeNode
    right: TreeNode`);
  def('ListNode', '', ['Object'], `
    val: int
    next: ListNode`);

  /* ---- static members ------------------------------------------------- */
  stat('Math', `
    abs(x) => num
    max(a, b) => num
    min(a, b) => num
    pow(a, b) => double
    sqrt(x) => double
    cbrt(x) => double
    floor(x) => double
    ceil(x) => double
    round(x) => long
    rint(x) => double
    exp(x) => double
    log(x) => double
    log10(x) => double
    hypot(x, y) => double
    signum(x) => double
    floorDiv(a, b) => int
    floorMod(a, b) => int
    ceilDiv(a, b) => int
    ceilMod(a, b) => int
    clamp(value, min, max) => num
    divideExact(a, b) => int
    addExact(a, b) => int
    subtractExact(a, b) => int
    multiplyExact(a, b) => int
    negateExact(a) => int
    toIntExact(l) => int
    absExact(a) => int
    random() => double
    sin(a) => double
    cos(a) => double
    tan(a) => double
    atan(a) => double
    atan2(y, x) => double
    toRadians(deg) => double
    toDegrees(rad) => double
    PI: double
    E: double`);
  stat('Integer', `
    MAX_VALUE: int
    MIN_VALUE: int
    SIZE: int
    BYTES: int
    parseInt(s[, radix]) => int
    valueOf(x) => Integer
    toString(i[, radix]) => String
    toBinaryString(i) => String
    toHexString(i) => String
    toOctalString(i) => String
    bitCount(i) => int
    compare(a, b) => int
    max(a, b) => int
    min(a, b) => int
    sum(a, b) => int
    signum(i) => int
    highestOneBit(i) => int
    lowestOneBit(i) => int
    numberOfLeadingZeros(i) => int
    numberOfTrailingZeros(i) => int
    reverse(i) => int
    reverseBytes(i) => int
    rotateLeft(i, d) => int
    rotateRight(i, d) => int
    parseUnsignedInt(s) => int
    toUnsignedString(i) => String
    compress(i, mask) => int
    expand(i, mask) => int
    divideUnsigned(a, b) => int
    remainderUnsigned(a, b) => int
    hashCode(i) => int`);
  stat('Long', `
    MAX_VALUE: long
    MIN_VALUE: long
    SIZE: int
    BYTES: int
    parseLong(s[, radix]) => long
    valueOf(x) => Long
    toString(l[, radix]) => String
    toBinaryString(l) => String
    toHexString(l) => String
    bitCount(l) => int
    compare(a, b) => int
    max(a, b) => long
    min(a, b) => long
    sum(a, b) => long
    signum(l) => int
    highestOneBit(l) => long
    lowestOneBit(l) => long
    numberOfLeadingZeros(l) => int
    numberOfTrailingZeros(l) => int
    reverse(l) => long
    compress(l, mask) => long
    expand(l, mask) => long
    hashCode(l) => int`);
  stat('Double', `
    MAX_VALUE: double
    MIN_VALUE: double
    POSITIVE_INFINITY: double
    NEGATIVE_INFINITY: double
    NaN: double
    parseDouble(s) => double
    valueOf(x) => Double
    toString(d) => String
    compare(a, b) => int
    isNaN(d) => boolean
    isInfinite(d) => boolean
    isFinite(d) => boolean
    max(a, b) => double
    min(a, b) => double
    sum(a, b) => double`);
  stat('Boolean', `
    TRUE: Boolean
    FALSE: Boolean
    parseBoolean(s) => boolean
    valueOf(x) => Boolean
    toString(b) => String
    compare(a, b) => int
    logicalAnd(a, b) => boolean
    logicalOr(a, b) => boolean
    logicalXor(a, b) => boolean`);
  stat('Character', `
    MAX_VALUE: char
    MIN_VALUE: char
    isDigit(c) => boolean
    isLetter(c) => boolean
    isLetterOrDigit(c) => boolean
    isAlphabetic(cp) => boolean
    isUpperCase(c) => boolean
    isLowerCase(c) => boolean
    isWhitespace(c) => boolean
    isSpaceChar(c) => boolean
    isEmoji(cp) => boolean
    isEmojiPresentation(cp) => boolean
    isEmojiModifier(cp) => boolean
    isEmojiModifierBase(cp) => boolean
    isEmojiComponent(cp) => boolean
    isExtendedPictographic(cp) => boolean
    toUpperCase(c) => char
    toLowerCase(c) => char
    getNumericValue(c) => int
    digit(c, radix) => int
    forDigit(d, radix) => char
    valueOf(c) => Character
    toString(c) => String
    toChars(cp) => char[]
    compare(a, b) => int
    hashCode(c) => int`);
  stat('String', `
    valueOf(x) => String
    join(delim, parts) => String
    format(fmt, args...) => String
    copyValueOf(chars) => String
    CASE_INSENSITIVE_ORDER: Comparator<String>`);
  stat('Arrays', `
    sort(a[, from, to][, cmp]) => void
    parallelSort(a) => void
    fill(a, val) => void
    asList(a...) => List<T>
    stream(a[, from, to]) => Stream<T>
    copyOf(a, len) => T[]
    copyOfRange(a, from, to) => T[]
    binarySearch(a, key) => int
    equals(a, b) => boolean
    deepEquals(a, b) => boolean
    toString(a) => String
    deepToString(a) => String
    setAll(a, i -> v) => void
    hashCode(a) => int
    deepHashCode(a) => int
    parallelPrefix(a, (x, y) -> z) => void
    mismatch(a, b) => int
    compare(a, b) => int`);
  stat('Collections', `
    sort(list[, cmp]) => void
    reverse(list) => void
    shuffle(list[, rnd]) => void
    swap(list, i, j) => void
    max(coll[, cmp]) => T
    min(coll[, cmp]) => T
    frequency(coll, o) => int
    unmodifiableList(list) => List<T>
    unmodifiableSet(set) => Set<T>
    unmodifiableMap(map) => Map<K,V>
    emptyList() => List<T>
    emptySet() => Set<T>
    emptyMap() => Map<K,V>
    singletonList(o) => List<T>
    singleton(o) => Set<T>
    singletonMap(k, v) => Map<K,V>
    nCopies(n, o) => List<T>
    reverseOrder([cmp]) => Comparator<T>
    addAll(coll, elems...) => boolean
    fill(list, o) => void
    binarySearch(list, key) => int
    rotate(list, dist) => void
    disjoint(c1, c2) => boolean
    copy(dest, src) => void
    synchronizedList(list) => List<T>
    unmodifiableSequencedCollection(c) => SequencedCollection<T>
    unmodifiableSequencedSet(s) => SequencedSet<T>
    unmodifiableSequencedMap(m) => SequencedMap<K,V>
    newSequencedSetFromMap(map) => SequencedSet<T>`);
  stat('Objects', `
    equals(a, b) => boolean
    hash(values...) => int
    hashCode(o) => int
    isNull(o) => boolean
    nonNull(o) => boolean
    requireNonNull(o) => T
    requireNonNullElse(o, def) => T
    toString(o) => String
    compare(a, b, cmp) => int
    checkIndex(i, n) => int`);
  stat('List', `
    of(e...) => List<E>
    copyOf(coll) => List<E>`);
  stat('Set', `
    of(e...) => Set<E>
    copyOf(coll) => Set<E>`);
  stat('Map', `
    Entry: class
    of(k1, v1, ...) => Map<K,V>
    ofEntries(entries...) => Map<K,V>
    entry(k, v) => Map.Entry<K,V>
    copyOf(map) => Map<K,V>`);
  stat('Map.Entry', `
    comparingByKey([cmp]) => Comparator<Map.Entry<K,V>>
    comparingByValue([cmp]) => Comparator<Map.Entry<K,V>>`);
  stat('Stream', `
    of(values...) => Stream<T>
    iterate(seed, x -> next) => Stream<T>
    generate(() -> v) => Stream<T>
    empty() => Stream<T>
    concat(a, b) => Stream<T>`);
  [['IntStream', 'int'], ['LongStream', 'long'], ['DoubleStream', 'double']].forEach(([S, p]) =>
    stat(S, `
    ${p === 'double' ? '' : 'range(from, to) => ' + S}
    ${p === 'double' ? '' : 'rangeClosed(from, to) => ' + S}
    of(values...) => ${S}
    iterate(seed, x -> next) => ${S}
    generate(() -> v) => ${S}
    empty() => ${S}
    concat(a, b) => ${S}`));
  stat('Gatherers', `
    windowFixed(size) => Gatherer
    windowSliding(size) => Gatherer
    fold(() -> init, (acc, x) -> acc) => Gatherer
    scan(() -> init, (acc, x) -> acc) => Gatherer
    mapConcurrent(maxConcurrency, x -> y) => Gatherer`);
  stat('HashMap', `
    newHashMap(expectedSize) => HashMap<K,V>`);
  stat('LinkedHashMap', `
    newLinkedHashMap(expectedSize) => LinkedHashMap<K,V>`);
  stat('HashSet', `
    newHashSet(expectedSize) => HashSet<E>`);
  stat('LinkedHashSet', `
    newLinkedHashSet(expectedSize) => LinkedHashSet<E>`);
  stat('IO', `
    println([x]) => void
    print(x) => void
    readln([prompt]) => String`);
  stat('Collectors', `
    toList() => Collector
    toSet() => Collector
    toMap(x -> key, x -> value[, merge]) => Collector
    groupingBy(x -> key[, downstream]) => Collector
    partitioningBy(x -> cond[, downstream]) => Collector
    counting() => Collector
    joining([delim]) => Collector
    summingInt(x -> int) => Collector
    summingLong(x -> long) => Collector
    summingDouble(x -> double) => Collector
    averagingInt(x -> int) => Collector
    averagingDouble(x -> double) => Collector
    mapping(x -> y, downstream) => Collector
    filtering(x -> cond, downstream) => Collector
    flatMapping(x -> stream, downstream) => Collector
    reducing(identity, (a, b) -> c) => Collector
    minBy(cmp) => Collector
    maxBy(cmp) => Collector
    toCollection(TreeSet::new) => Collector
    collectingAndThen(downstream, f) => Collector
    toUnmodifiableList() => Collector
    toUnmodifiableSet() => Collector
    toUnmodifiableMap(x -> key, x -> value) => Collector
    teeing(c1, c2, (a, b) -> r) => Collector`);
  stat('Comparator', `
    comparing(x -> key[, cmp]) => Comparator<T>
    comparingInt(x -> int) => Comparator<T>
    comparingLong(x -> long) => Comparator<T>
    comparingDouble(x -> double) => Comparator<T>
    naturalOrder() => Comparator<T>
    reverseOrder() => Comparator<T>
    nullsFirst(cmp) => Comparator<T>
    nullsLast(cmp) => Comparator<T>`);
  stat('Optional', `
    of(v) => Optional<T>
    ofNullable(v) => Optional<T>
    empty() => Optional<T>`);
  stat('System', `
    out: PrintStream
    err: PrintStream
    currentTimeMillis() => long
    nanoTime() => long
    arraycopy(src, srcPos, dest, destPos, len) => void
    exit(status) => void
    lineSeparator() => String
    identityHashCode(o) => int`);
  stat('BigInteger', `
    ZERO: BigInteger
    ONE: BigInteger
    TWO: BigInteger
    TEN: BigInteger
    valueOf(n) => BigInteger`);
  stat('BigDecimal', `
    ZERO: BigDecimal
    ONE: BigDecimal
    TEN: BigDecimal
    valueOf(x) => BigDecimal`);

  const ALIAS = {
    Entry: 'Map.Entry', 'AbstractMap.SimpleEntry': 'Map.Entry', SimpleEntry: 'Map.Entry',
    SortedMap: 'NavigableMap', SortedSet: 'NavigableSet', StringBuffer: 'StringBuilder',
    Vector: 'ArrayList', Iterable: 'Collection', ConcurrentHashMap: 'HashMap', Hashtable: 'HashMap',
    AbstractMap: 'Map',
  };
  function canon(n) { return ALIAS[n] || n; }

  const PRIMS = ['int', 'long', 'double', 'float', 'boolean', 'char', 'byte', 'short', 'void'];
  const BOX = { int: 'Integer', long: 'Long', double: 'Double', float: 'Float', boolean: 'Boolean',
    char: 'Character', byte: 'Byte', short: 'Short' };
  function box(t) { return BOX[t] || t; }

  const KEYWORDS = ('abstract assert boolean break byte case catch char class continue default do ' +
    'double else enum extends false final finally float for if implements import instanceof int ' +
    'interface long new null package private protected public record return short static super ' +
    'switch this throw throws true try var void volatile while yield').split(' ');
  const TYPES = Array.from(new Set(Object.keys(DEFS).concat(Object.keys(STATICS), ['Float', 'Short',
    'Byte', 'Number', 'Void', 'Exception', 'RuntimeException', 'IllegalArgumentException', 'Function',
    'BiFunction', 'Supplier', 'Consumer', 'BiConsumer', 'Predicate', 'BiPredicate', 'UnaryOperator',
    'BinaryOperator', 'IntBinaryOperator', 'Random', 'SortedMap', 'SortedSet', 'Entry', 'Collector',
    'Iterable', 'CharSequence', 'Gatherer', 'RandomGenerator']))).filter(k => k.indexOf('.') < 0);

  /* ---- types ---------------------------------------------------------- */
  // Split "Map<String, List<Integer>>" into {name: "Map", args: ["String", "List<Integer>"], dims: 0}.
  function parseType(t) {
    t = (t || '').replace(/\bjava\.(?:util|lang|math)\.(?:function\.|stream\.)?/g, '')
      .replace(/\bfinal\s+/g, '').replace(/\?\s*(?:extends|super)\s+/g, '').trim();
    let dims = 0, m;
    while ((m = t.match(/(\[\s*\]|\.\.\.)\s*$/))) { dims++; t = t.slice(0, m.index).trim(); }
    const lt = t.indexOf('<');
    if (lt < 0) return { name: t.replace(/\s+/g, ''), args: [], dims: dims };
    const name = t.slice(0, lt).replace(/\s+/g, '');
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
    return { name: name, args: args, dims: dims };
  }
  function stripDim(t) { return t.replace(/\s*(\[\s*\]|\.\.\.)\s*$/, ''); }
  // Replace type variables (E, K, V, T) by the declaration's arguments.
  function subst(s, params, args) {
    return s.replace(/\b[A-Z]\b/g, v => {
      const i = params.indexOf(v);
      return i >= 0 && args[i] && args[i] !== '?' ? args[i] : v;
    });
  }
  function bind(m, params, args) {
    const ret = subst(m.ret, params, args);
    return { name: m.name, ret: ret, field: m.field,
      sig: m.field ? ret : m.name + '(' + m.params + ')' + ARROW + ret };
  }

  // All instance members of a type, own first, then inherited; null if unknown.
  function instanceMembers(t) {
    const p = parseType(t);
    if (p.dims) {
      return [{ name: 'length', ret: 'int', field: true, sig: 'int' },
        { name: 'clone', ret: t, field: false, sig: 'clone()' + ARROW + t.replace(/\s+/g, '') }];
    }
    if (!DEFS[canon(p.name)]) return null;
    const out = [], seen = new Set();
    (function walk(cls, args, depth) {
      const d = DEFS[cls];
      if (!d || depth > 8) return;
      for (const m of d.members) {
        const key = m.name + '(' + m.params + ')' + (m.field ? ':' : '');
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(bind(m, d.params, args));
      }
      for (const par of d.parents) {
        const pp = parseType(subst(par, d.params, args));
        walk(canon(pp.name), pp.args, depth + 1);
      }
    })(canon(p.name), p.args, 0);
    return out;
  }
  function staticMembers(cls) {
    const s = STATICS[cls];
    return s ? s.map(m => bind(m, [], [])) : null;
  }
  // What iterating over / indexing a value of this type gives.
  function elementOf(t) {
    if (!t) return '';
    const p = parseType(t);
    if (p.dims) return stripDim(t);
    const it = (instanceMembers(t) || []).find(m => m.name === 'iterator');
    return it ? (parseType(it.ret).args[0] || '') : '';
  }

  /* ---- scanning ------------------------------------------------------- */
  function isId(c) { return !!c && /[\w$]/.test(c); }
  function wsBack(text, i) { while (i > 0 && /\s/.test(text[i - 1])) i--; return i; }
  function escapeRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  // text[i-1] is `close`; index of the matching `open`, or -1.
  function matchBack(text, i, open, close) {
    let depth = 0;
    for (let k = i - 1; k >= 0; k--) {
      const c = text[k];
      if ((c === '"' || c === "'") && open !== '<') {
        k = text.lastIndexOf(c, k - 1);
        if (k < 0) return -1;
        continue;
      }
      if (c === close) depth++;
      else if (c === open && --depth === 0) return k;
      if (open === '<' && /[;{}()=]/.test(c)) return -1;
    }
    return -1;
  }
  // text[i] is `open`; index of the matching `close`, or -1.
  function matchFwd(text, i, open, close) {
    let depth = 0;
    for (let k = i; k < text.length; k++) {
      const c = text[k];
      if ((c === '"' || c === "'") && open !== '<') {
        k = text.indexOf(c, k + 1);
        if (k < 0) return -1;
        continue;
      }
      if (c === open) depth++;
      else if (c === close && --depth === 0) return k;
    }
    return -1;
  }
  // Index where an expression starting at `i` ends: the first `stops` char at depth 0.
  function exprEnd(text, i, stops) {
    let depth = 0;
    for (let k = i; k < text.length; k++) {
      const c = text[k];
      if (c === '"' || c === "'") { const e = text.indexOf(c, k + 1); if (e < 0) return -1; k = e; continue; }
      if ('([{'.includes(c)) depth++;
      else if (')]}'.includes(c)) { if (depth === 0) return stops.includes(c) ? k : -1; depth--; }
      else if (depth === 0 && stops.includes(c)) return k;
    }
    return -1;
  }

  // The type written just before index `idx` (`Map<String, Integer> `, `int[] `), or ''.
  function typeBefore(text, idx) {
    let i = wsBack(text, idx);
    const end = i;
    for (;;) {
      if (text[i - 1] === ']') {
        const j = wsBack(text, i - 1);
        if (text[j - 1] !== '[') return '';
        i = wsBack(text, j - 1);
      } else if (text.slice(i - 3, i) === '...') {
        i = wsBack(text, i - 3);
      } else break;
    }
    if (text[i - 1] === '>') {
      const q = matchBack(text, i, '<', '>');
      if (q < 0 || i - q > 160 || !/^<[\w$\s,.<>?\[\]]*>$/.test(text.slice(q, i))) return '';
      i = wsBack(text, q);
    }
    let k = i;
    while (k > 0 && /[\w$.]/.test(text[k - 1])) k--;
    if (k === i || text[k] === '.') return '';
    const head = text.slice(k, i);
    if (!(PRIMS.includes(head) || head === 'var' || /^[A-Z][\w$.]*$/.test(head))) return '';
    return text.slice(k, end).trim();
  }

  // How `name` was declared: the last declaration before `pos`, else the first after.
  function declaredType(text, name, pos, depth) {
    depth = depth || 0;
    if (depth > 6 || !name) return '';
    if (pos == null) pos = text.length;
    const re = new RegExp('(^|[^\\w$.])' + escapeRe(name) + '(?![\\w$])', 'g');
    let m, before = '', after = '';
    while ((m = re.exec(text))) {
      const idx = m.index + m[1].length, endN = idx + name.length;
      const f = text.slice(endN, endN + 40).match(/^\s*(=(?!=)|;|,|\)|:(?!:))/);
      if (!f) continue;
      const t = typeBefore(text, idx) || laterDeclarator(text, idx, endN);
      if (!t) continue;
      let ty = t;
      if (parseType(t).name === 'var') {
        ty = '';
        const at = endN + f[0].length;
        if (f[1] === '=') ty = rhsType(text, at, depth + 1);
        else if (f[1] === ':') {
          const e = exprEnd(text, at, ')');
          if (e > 0) ty = elementOf(exprType(text, e, depth + 1));
        }
        if (!ty) continue;
      }
      if (idx < pos) before = ty;
      else if (!after) after = ty;
    }
    return before || after || lambdaParamType(text, name, pos, depth);
  }

  // `int a = 0, b = 1;` / `for (int i = 0, j = n - 1; ...)`: the type of a later declarator.
  function laterDeclarator(text, idx, endN) {
    let k = wsBack(text, idx) - 1;
    if (text[k] !== ',') return '';
    const pairs = { ')': '(', ']': '[' };
    for (; k >= 0; k--) {
      const c = text[k];
      if (pairs[c]) { k = matchBack(text, k + 1, pairs[c], c); if (k < 0) return ''; continue; }
      if (c === ';' || c === '{' || c === '}' || c === '(') break;
    }
    let i = k + 1;
    const mods = text.slice(i, idx).match(/^\s*(?:(?:final|private|public|protected|static)\s+)*/);
    i += mods[0].length;
    const hm = text.slice(i, idx).match(/^[A-Za-z_$][\w$.]*/);
    if (!hm) return '';
    let e = i + hm[0].length;
    if (text[e] === '<') { const g = matchFwd(text, e, '<', '>'); if (g < 0 || g > idx) return ''; e = g + 1; }
    while (/^\s*\[\s*\]/.test(text.slice(e, idx))) e = text.indexOf(']', e) + 1;
    const decl = text.slice(e, idx).match(/^\s+[A-Za-z_$][\w$]*\s*(?:\[\s*\])*\s*[=,]/);
    if (!decl) return '';
    const type = text.slice(i, e).trim();
    return typeBefore(type + ' ', type.length + 1) ? type : '';
  }

  /* ---- lambda parameters ---------------------------------------------- */
  // The element type a stream/collection/optional hands to its lambdas.
  function lambdaElem(t) {
    const p = parseType(t);
    const prim = { IntStream: 'int', LongStream: 'long', DoubleStream: 'double' }[p.name];
    if (prim) return prim;
    if (['Stream', 'Optional', 'Comparator'].includes(p.name)) return p.args[0] || '';
    return elementOf(t);
  }
  function known(t) { return t && t !== '?' && !/^[A-Z]$/.test(t) ? t : ''; }
  const ELEM_LAMBDA = ['forEach', 'removeIf', 'filter', 'map', 'mapToInt', 'mapToLong', 'mapToDouble',
    'mapToObj', 'flatMap', 'mapMulti', 'anyMatch', 'allMatch', 'noneMatch', 'peek', 'takeWhile',
    'dropWhile', 'forEachOrdered', 'ifPresent', 'ifPresentOrElse', 'replaceAll', 'sorted', 'min', 'max',
    'reduce', 'sort', 'forEachRemaining', 'thenComparing', 'thenComparingInt', 'thenComparingLong',
    'thenComparingDouble'];
  const ORDERED = ['PriorityQueue', 'TreeSet', 'TreeMap', 'ConcurrentSkipListSet', 'ConcurrentSkipListMap'];

  // Types a lambda (or comparator factory) written at index `at` receives as parameters.
  function argLambdaTypes(text, at, depth) {
    if (depth > 6) return [];
    let k = wsBack(text, at) - 1;
    if (text[k] !== '(' && text[k] !== ',') return [];
    const pairs = { ')': '(', ']': '[', '}': '{' };
    let argIdx = 0;
    for (; k >= 0; k--) {
      const c = text[k];
      if (pairs[c]) { k = matchBack(text, k + 1, pairs[c], c); if (k < 0) return []; continue; }
      if (c === '"' || c === "'") { k = text.lastIndexOf(c, k - 1); if (k < 0) return []; continue; }
      if (c === '(') break;
      if (c === ',') argIdx++;
      if (c === ';' || c === '{' || c === '}') return [];
    }
    if (k < 0) return [];
    const open = k;
    let j = wsBack(text, open), gen = '';
    if (text[j - 1] === '>') {
      const q = matchBack(text, j, '<', '>');
      if (q < 0) return [];
      gen = text.slice(q, j);
      j = wsBack(text, q);
    }
    let s = j;
    while (s > 0 && isId(text[s - 1])) s--;
    const name = text.slice(s, j);
    if (!name) return [];
    const nw = wsBack(text, s);
    const arg0 = () => { const e = exprEnd(text, open + 1, ',)'); return e > 0 ? exprType(text, e, depth + 1) : ''; };
    if (text.slice(nw - 3, nw) === 'new' && !isId(text[nw - 4])) {
      if (!ORDERED.includes(name)) return [];
      let T = parseType(name + gen).args[0] || '';
      if (!T) {          // diamond: take it from `PriorityQueue<int[]> pq = new ...`
        const eq = wsBack(text, nw - 3);
        if (text[eq - 1] === '=') {
          let v = wsBack(text, eq - 1), v0 = v;
          while (v > 0 && isId(text[v - 1])) v--;
          const lhs = v < v0 ? typeBefore(text, v) : '';
          T = lhs ? parseType(lhs).args[0] || '' : '';
        }
      }
      return [known(T), known(T)];
    }
    const dot = wsBack(text, s);
    if (text[dot - 1] !== '.') return [];
    const st = resolve(text, dot - 1, depth + 1);
    if (!st) return [];
    if (st.cls) {
      const key = st.cls + '.' + name;
      if (/^(Arrays\.(sort|parallelSort|parallelPrefix)|Collections\.(sort|max|min|binarySearch))$/.test(key)) {
        const e = elementOf(arg0());
        return [known(e), known(e)];
      }
      if (key === 'Arrays.setAll') return ['int'];
      if (/^(Comparator\.comparing\w*|Comparator\.(nullsFirst|nullsLast))$/.test(key)) {
        const outer = argLambdaTypes(text, outerStart(text, s), depth + 1);
        return [outer[0] || '', outer[0] || ''];
      }
      if (/^Stream\.(iterate|generate)$/.test(key)) return [];
      return [];
    }
    const t = st.type, p = parseType(t);
    if (p.name === 'Comparator' && !known(p.args[0] || '')) {
      const outer = argLambdaTypes(text, outerStart(text, s), depth + 1);
      return [outer[0] || '', outer[0] || ''];
    }
    const mem = instanceMembers(t) || [];
    if (mem.some(m => m.name === 'entrySet')) {
      const K = known(p.args[0] || ''), V = known(p.args[1] || '');
      if (['forEach', 'replaceAll', 'compute', 'computeIfPresent'].includes(name)) return [K, V];
      if (name === 'computeIfAbsent') return [K];
      if (name === 'merge') return [V, V];
      return [];
    }
    if (ELEM_LAMBDA.includes(name)) {
      const e = known(lambdaElem(t));
      return [e, e];
    }
    return [];
  }
  // Start of the dotted expression whose last name begins at `s` (e.g. `Comparator.comparingInt`).
  function outerStart(text, s) {
    const segs = scanBack(text, s + (text.slice(s).match(/^[\w$]+/) || [''])[0].length);
    return segs ? segs.start : s;
  }

  // The nearest lambda before `pos` that has a parameter called `name`.
  function lambdaParamType(text, name, pos, depth) {
    if (depth > 6) return '';
    const re = /(\(([^()]*)\)|([A-Za-z_$][\w$]*))\s*->/g;
    let m, hit = null;
    while ((m = re.exec(text)) && m.index < pos) {
      const params = m[2] != null ? m[2].split(',').map(x => x.trim()) : [m[3]];
      const i = params.indexOf(name);
      if (i >= 0) hit = { at: m.index, i: i };
    }
    if (!hit) return '';
    return argLambdaTypes(text, hit.at, depth + 1)[hit.i] || '';
  }

  // Type of the right-hand side of `var x = ...` starting at `i`.
  function rhsType(text, i, depth) {
    while (/\s/.test(text[i] || '')) i++;
    const nm = text.slice(i).match(/^new\s+([\w$.]+)\s*/);
    if (nm) {
      let k = i + nm[0].length, gen = '';
      if (text[k] === '<') {
        const e = matchFwd(text, k, '<', '>');
        if (e < 0) return '';
        gen = text.slice(k, e + 1).replace(/\s+/g, '');
        k = e + 1;
        while (/\s/.test(text[k] || '')) k++;
      }
      if (text[k] === '[') {
        let dims = 0;
        while (text[k] === '[') {
          const e = matchFwd(text, k, '[', ']');
          if (e < 0) break;
          dims++; k = e + 1;
          while (/\s/.test(text[k] || '')) k++;
        }
        return nm[1] + gen + '[]'.repeat(dims);
      }
      return gen === '<>' ? nm[1] : nm[1] + gen;
    }
    const e = exprEnd(text, i, ';,)');
    return e > 0 ? exprType(text, e, depth) : '';
  }

  // Declared return type of a method in the buffer (e.g. a helper `dfs`).
  function methodReturnType(text, name) {
    const re = new RegExp('(^|[^\\w$.])' + escapeRe(name) + '\\s*\\(', 'g');
    let m;
    while ((m = re.exec(text))) {
      const t = typeBefore(text, m.index + m[1].length);
      if (t && parseType(t).name !== 'var') return t;
    }
    return '';
  }

  // Split the expression ending at `end` into segments: base, then .field / .call() / [index].
  function scanBack(text, end) {
    const segs = [];
    let i = end, start = end;
    for (let guard = 0; guard < 60; guard++) {
      i = wsBack(text, i);
      const c = text[i - 1];
      if (c === ')') {
        const p = matchBack(text, i, '(', ')');
        if (p < 0) return null;
        let j = wsBack(text, p), gen = '';
        if (text[j - 1] === '>') {
          const q = matchBack(text, j, '<', '>');
          if (q < 0) return null;
          gen = text.slice(q, j).replace(/\s+/g, '');
          j = wsBack(text, q);
        }
        let k = j;
        while (k > 0 && isId(text[k - 1])) k--;
        const name = text.slice(k, j);
        if (!name) { segs.unshift({ kind: 'paren', open: p, close: i - 1 }); start = p; break; }
        const nw = wsBack(text, k);
        if (text.slice(nw - 3, nw) === 'new' && !isId(text[nw - 4])) {
          // `new java.util.X` is rare; `new X<..>(..)`
          segs.unshift({ kind: 'new', type: gen === '<>' ? name : name + gen });
          start = nw - 3;
          break;
        }
        segs.unshift({ kind: 'call', name: name, aStart: p + 1, aEnd: i - 1 });
        i = start = k;
      } else if (c === ']') {
        const p = matchBack(text, i, '[', ']');
        if (p < 0) return null;
        segs.unshift({ kind: 'index' });
        i = start = p;
        continue;
      } else if (c === '"') {
        segs.unshift({ kind: 'lit', type: 'String' });
        start = Math.max(0, text.lastIndexOf('"', i - 2));
        break;
      } else if (c === "'") {
        segs.unshift({ kind: 'lit', type: 'char' });
        start = Math.max(0, text.lastIndexOf("'", i - 2));
        break;
      } else if (isId(c)) {
        let k = i;
        while (k > 0 && isId(text[k - 1])) k--;
        const name = text.slice(k, i);
        if (/^\d/.test(name)) {
          if (text[k - 1] === '.') return null;
          segs.unshift({ kind: 'lit', type: /[lL]$/.test(name) ? 'long' : 'int' });
          start = k;
          break;
        }
        const nw = wsBack(text, k);
        if (text.slice(nw - 3, nw) === 'new' && !isId(text[nw - 4])) {
          let d = 0;
          while (segs.length && segs[0].kind === 'index') { segs.shift(); d++; }
          segs.unshift({ kind: 'new', type: name + '[]'.repeat(d) });
          start = nw - 3;
          break;
        }
        segs.unshift({ kind: 'name', name: name });
        i = start = k;
      } else return null;
      const j = wsBack(text, i);
      if (text[j - 1] === '.' && text[j - 2] !== '.') { i = j - 1; continue; }
      break;
    }
    if (!segs.length || segs[0].kind === 'index') return null;
    segs.start = start;
    return segs;
  }

  // End index of argument `n` of a call segment, or -1.
  function argEnd(text, s, n) {
    let i = s.aStart;
    for (let a = 0; a <= n; a++) {
      const e = exprEnd(text, i, ',)');
      if (e < 0 || e > s.aEnd) return -1;
      if (a === n) return text.slice(i, e).trim() ? e : -1;
      if (e === s.aEnd) return -1;
      i = e + 1;
    }
    return -1;
  }

  function listOf(wrap, t) {
    if (!t) return wrap + '<?>';
    const p = parseType(t);
    if (p.dims === 1 && !PRIMS.includes(stripDim(t))) return wrap + '<' + stripDim(t) + '>';
    return wrap + '<' + box(t) + '>';
  }
  // Calls whose result depends on their arguments.
  const STATIC_SPECIAL = {
    'Arrays.stream': a => {
      const e = a(0) ? elementOf(a(0)) : '';
      return { int: 'IntStream', long: 'LongStream', double: 'DoubleStream' }[e] || 'Stream<' + (box(e) || '?') + '>';
    },
    'Arrays.copyOf': a => a(0),
    'Arrays.copyOfRange': a => a(0),
    'Arrays.asList': a => listOf('List', a(0)),
    'List.of': a => listOf('List', a(0)),
    'Set.of': a => listOf('Set', a(0)),
    'Stream.of': a => listOf('Stream', a(0)),
    'List.copyOf': a => 'List<' + (elementOf(a(0)) || '?') + '>',
    'Set.copyOf': a => 'Set<' + (elementOf(a(0)) || '?') + '>',
    'Map.of': a => 'Map<' + (box(a(0)) || '?') + ',' + (box(a(1)) || '?') + '>',
    'Map.entry': a => 'Map.Entry<' + (box(a(0)) || '?') + ',' + (box(a(1)) || '?') + '>',
    'Collections.max': a => elementOf(a(0)),
    'Collections.min': a => elementOf(a(0)),
    'Collections.unmodifiableList': a => a(0),
    'Collections.unmodifiableSet': a => a(0),
    'Collections.unmodifiableMap': a => a(0),
    'Objects.requireNonNull': a => a(0),
    'Objects.requireNonNullElse': a => a(0),
    'Optional.of': a => 'Optional<' + (box(a(0)) || '?') + '>',
    'Optional.ofNullable': a => 'Optional<' + (box(a(0)) || '?') + '>',
  };
  function collectType(streamType, args) {
    const T = parseType(streamType).args[0] || '?';
    const c = args.replace(/\s+/g, '');
    if (/^Collectors\.(toList|toUnmodifiableList)\(\)/.test(c)) return 'List<' + T + '>';
    if (/^Collectors\.(toSet|toUnmodifiableSet)\(\)/.test(c)) return 'Set<' + T + '>';
    if (/^Collectors\.joining\(/.test(c)) return 'String';
    if (/^Collectors\.counting\(/.test(c)) return 'Long';
    if (/^Collectors\.groupingBy\(.*Collectors\.counting\(\)\)$/.test(c)) return 'Map<?,Long>';
    if (/^Collectors\.groupingBy\(/.test(c)) return 'Map<?,List<' + T + '>>';
    if (/^Collectors\.partitioningBy\(/.test(c)) return 'Map<Boolean,List<' + T + '>>';
    if (/^Collectors\.(toMap|toUnmodifiableMap)\(/.test(c)) return 'Map<?,?>';
    const tc = c.match(/^Collectors\.toCollection\((\w+)::new\)/);
    if (tc) return tc[1] + '<' + T + '>';
    return '';
  }

  // Resolve the expression ending at `end` to {type} or {cls} (a class used statically).
  function resolve(text, end, depth) {
    depth = depth || 0;
    if (depth > 8) return null;
    const segs = scanBack(text, end);
    if (!segs) return null;
    const s0 = segs[0];
    let st = null;
    if (s0.kind === 'name') {
      if (s0.name === 'this') st = { cls: 'this' };
      else {
        const t = declaredType(text, s0.name, end, depth + 1);
        if (t) st = { type: t };
        else if (STATICS[s0.name] || DEFS[canon(s0.name)] && /^[A-Z]/.test(s0.name)) st = { cls: canon(s0.name) };
        else return null;
      }
    } else if (s0.kind === 'call') {
      const t = methodReturnType(text, s0.name);
      if (!t) return null;
      st = { type: t };
    } else if (s0.kind === 'new' || s0.kind === 'lit') {
      st = { type: s0.type };
    } else if (s0.kind === 'paren') {
      const inner = text.slice(s0.open + 1, s0.close);
      const cast = inner.match(/^\s*\(\s*([\w$.<>\[\],\s?]+?)\s*\)\s*[\w$("']/);
      if (cast && typeBefore(cast[1] + ' ', cast[1].length + 1)) st = { type: cast[1] };
      else st = resolve(text, s0.close, depth + 1);
      if (!st) return null;
    }
    for (let n = 1; n < segs.length && st; n++) st = step(text, st, segs[n], depth);
    return st;
  }

  function step(text, st, s, depth) {
    const argT = n => { const e = argEnd(text, s, n); return e < 0 ? '' : exprType(text, e, depth + 1); };
    if (st.cls === 'this') {
      const t = s.kind === 'name' ? declaredType(text, s.name, text.length, depth + 1)
        : s.kind === 'call' ? methodReturnType(text, s.name) : '';
      return t ? { type: t } : null;
    }
    if (st.cls) {
      if (s.kind === 'name') {
        const sub = st.cls + '.' + s.name;
        if (STATICS[sub] || DEFS[sub]) return { cls: sub };
        const f = (staticMembers(st.cls) || []).find(m => m.field && m.name === s.name);
        return f ? { type: f.ret } : null;
      }
      if (s.kind === 'call') {
        const sp = STATIC_SPECIAL[st.cls + '.' + s.name];
        if (sp) { const t = sp(argT); return t ? { type: t } : null; }
        const m = (staticMembers(st.cls) || []).find(x => !x.field && x.name === s.name);
        return m ? { type: m.ret } : null;
      }
      return null;
    }
    const p = parseType(st.type);
    if (s.kind === 'index') return p.dims ? { type: stripDim(st.type) } : null;
    if (s.kind === 'call' && s.name === 'gather' && p.name === 'Stream') {
      const g = text.slice(s.aStart, s.aEnd).replace(/\s+/g, '');
      const T = p.args[0] || '?';
      return { type: /^Gatherers\.window(Fixed|Sliding)\(/.test(g) ? 'Stream<List<' + T + '>>' : 'Stream<?>' };
    }
    if (s.kind === 'call' && s.name === 'collect' && p.name === 'Stream') {
      const t = collectType(st.type, text.slice(s.aStart, s.aEnd));
      return t ? { type: t } : null;
    }
    const isField = s.kind === 'name';
    const m = (instanceMembers(st.type) || []).find(x => x.name === s.name && x.field === isField);
    return m ? { type: m.ret } : null;
  }

  function exprType(text, end, depth) {
    const st = resolve(text, end, depth);
    return st && st.type ? st.type : '';
  }
  // Type of the expression just before a `.` at `end`; a class used statically comes back as 'static:Math'.
  function receiverType(text, end) {
    const st = resolve(text, end, 0);
    return !st ? '' : st.cls ? 'static:' + st.cls : st.type;
  }

  /* ---- the hint function ---------------------------------------------- */
  function identifiers(text) {
    const clean = text.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ')
      .replace(/"(?:\\.|[^"\\\n])*"/g, '""').replace(/'(?:\\.|[^'\\\n])'/g, "''");
    const counts = new Map();
    for (const w of clean.match(/[A-Za-z_$][\w$]+/g) || []) counts.set(w, (counts.get(w) || 0) + 1);
    return counts;
  }

  function makeItem(name, label, full) {
    return { text: name, label: full || label || '', render(el) {
      el.appendChild(document.createTextNode(name));
      if (label) {
        const b = document.createElement('span');
        b.className = 'hk';
        b.textContent = label;
        el.appendChild(b);
      }
    } };
  }

  function hint(cm) {
    const cur = cm.getCursor(), line = cm.getLine(cur.line);
    let start = cur.ch;
    while (start && /[\w$]/.test(line.charAt(start - 1))) start--;
    const word = line.slice(start, cur.ch);
    const from = CodeMirror.Pos(cur.line, start);
    const text = cm.getValue();
    const offset = cm.indexFromPos(from);
    const before = line.slice(0, start);
    const lw = word.toLowerCase();
    const tier = w => w.startsWith(word) ? 0 : w.toLowerCase().startsWith(lw) ? 1
      : word && w.toLowerCase().includes(lw) ? 2 : -1;

    const dot = before.match(/\.\s*$/);
    if (dot && !/\.\.\s*$/.test(before)) {
      const st = resolve(text, offset - dot[0].length, 0);
      const pool = !st ? null : st.cls ? staticMembers(st.cls) : instanceMembers(st.type);
      if (pool && pool.length) {
        const seen = new Set(), rows = [];
        pool.forEach((m, i) => {
          const key = m.name + '|' + m.sig;
          const t = tier(m.name);
          if (seen.has(key) || t < 0) return;
          seen.add(key);
          rows.push({ m: m, t: t, i: i });
        });
        if (!rows.length) return null;
        rows.sort((a, b) => a.t - b.t || a.m.name.localeCompare(b.m.name) || a.i - b.i);
        const list = rows.slice(0, 150).map(r => makeItem(r.m.name,
          r.m.field ? r.m.sig : r.m.sig.slice(r.m.name.length), r.m.sig));
        return { list: list, from: from, to: cur };
      }
      if (!word) return null;              // unknown type: say nothing rather than guess
    }
    if (word.length < 2) return null;

    const counts = identifiers(text);
    const rows = [], seen = new Set();
    const add = (w, kind, local) => {
      if (seen.has(w)) return;
      const t = tier(w);
      if (t < 0) return;
      seen.add(w);
      rows.push({ w: w, kind: kind, t: t, local: local });
    };
    counts.forEach((n, w) => {
      if (w === word && n < 2) return;     // only the word being typed
      if (KEYWORDS.includes(w) || TYPES.includes(w) || PRIMS.includes(w)) return;
      add(w, null, true);
    });
    PRIMS.forEach(w => add(w, 'primitive', false));
    KEYWORDS.forEach(w => add(w, 'keyword', false));
    TYPES.forEach(w => add(w, 'class', false));
    if (!rows.length) return null;
    rows.sort((a, b) => a.t - b.t || (b.local - a.local) || a.w.length - b.w.length || a.w.localeCompare(b.w));
    const list = rows.slice(0, 50).map(r => {
      if (!r.local) return makeItem(r.w, r.kind);
      const t = declaredType(text, r.w, offset);
      if (t) return makeItem(r.w, t.replace(/\s+/g, ''));
      const ret = methodReturnType(text, r.w);
      return makeItem(r.w, ret ? '()' + ARROW + ret.replace(/\s+/g, '') : '');
    });
    return { list: list, from: from, to: cur };
  }

  return { hint: hint, declaredType: declaredType, receiverType: receiverType, parseType: parseType,
    instanceMembers: instanceMembers, staticMembers: staticMembers, elementOf: elementOf };
})();
