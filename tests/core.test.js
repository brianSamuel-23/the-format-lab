'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
require('../js/core/json.js');
require('../js/core/stringify.js');
require('../js/core/diff.js');
require('../js/core/base64.js');
const { json, stringify, diff, base64 } = globalThis.FormatLab;

test('json: matches JSON.stringify for ordinary data', () => {
  const data = { a: [1, 2, { b: null }], 'x y': 'é\n"q"', e: {}, f: [], t: true, n: -1.5 };
  for (const indent of ['  ', '    ', '\t', '']) assert.equal(json.format(json.parse(JSON.stringify(data)), { indent }), JSON.stringify(data, null, indent));
});

test('json: keeps numbers, escapes and repeated keys as written', () => {
  const text = '{"id":12345678901234567890,"p":1.0,"e":1E5,"s":"\\u00e9","id":2}';
  const root = json.parse(text);
  assert.equal(json.format(root, { indent: '' }), text);
  assert.deepEqual(json.describe(root).duplicates, ['id']);
});

test('json: sorts keys', () => {
  assert.equal(json.format(json.parse('{"b":1,"a":{"d":1,"c":2}}'), { indent: '', sortKeys: true }), '{"a":{"c":2,"d":1},"b":1}');
});

test('json: accepts and rejects the same text as JSON.parse', () => {
  const cases = ['', '1', '-0', '01', '1.', '.5', '+1', '1e', '1e+2', '-', '"a', '"\\x"', '"\\u12"', '"\t"', '[1,]', '{"a":1,}', '{a:1}', "{'a':1}", '[1 2]', '{"a" 1}', 'tru', 'truex', 'NaN', 'null', '[1]]', '// c\n1', '[', '{', '{"a"', '{"a":', '[,1]', ' [1 ] ', '\u00a0[1]', '"\u2028"', '1-2', '{"__proto__":1}'];
  for (const c of cases) {
    let native = true;
    try { JSON.parse(c); } catch { native = false; }
    let ours = true;
    try { json.parse(c); } catch (e) { ours = false; assert.equal(typeof e.pos, 'number', c + ' ' + e.stack); }
    assert.equal(ours, native, JSON.stringify(c));
  }
});

test('json: reports the line and column of an error', () => {
  assert.throws(() => json.parse('{\n  "a": 1,\n}'), (e) => e.line === 2 && e.column === 9 && /Extra comma/.test(e.message));
});

test('json: the line view is the same text as the formatted output', () => {
  const root = json.parse('{"b":[1,[],{"x":{}}],"a":{"d":"\\u00e9","c":null},"b":2}');
  for (const sortKeys of [false, true]) {
    const list = json.lines(root, { sortKeys });
    const text = list.map((l) => { let s = '  '.repeat(l.depth); json.writeLine(l, (k, p) => { s += p; }); return s; }).join('\n');
    assert.equal(text, json.format(root, { sortKeys }));
    list.forEach((l, i) => {
      if (l.kind === 'open') { assert.equal(list[l.end].kind, 'close'); assert.equal(list[l.end].node, l.node); }
      if (l.parent >= 0) assert.ok(l.parent < i && i < list[l.parent].end);
      assert.equal(l.depth, l.parent < 0 ? 0 : list[l.parent].depth + 1);
    });
  }
});

test('json: searches keys and values', () => {
  const list = json.lines(json.parse('{"id":1,"Width":"id","a.b":"caf\\u00e9","n":[{"id":null}]}'));
  const found = (q, o) => json.search(list, q, o).map((m) => `${m.line}${m.part[0]}`).join(' ');
  assert.equal(found('id'), '1k 2k 2v 6k');
  assert.equal(found('ID', { scope: 'keys' }), '1k 2k 6k');
  assert.equal(found('id', { scope: 'keys', exact: true }), '1k 6k');
  assert.equal(found('"id"', { scope: 'keys' }), '1k 6k');
  assert.equal(found('id', { scope: 'values' }), '2v');
  assert.equal(found('a.b'), '3k');
  assert.equal(found('caf\u00e9'), '3v');
  assert.equal(found('null'), '6v');
  assert.equal(found(''), '');
  for (const q of '\\^$.*+?()[]{}|/-') json.search(list, q);
  assert.deepEqual(json.matcher('a')('"banana"'), [[2, 3], [4, 5], [6, 7]]);
});

test('json: counts elements', () => {
  const d = json.describe(json.parse('[{"tags":[1,2]},{"tags":[]},3]'));
  assert.equal(d.elements, 3);
  assert.deepEqual(d.elementTypes, { object: 2, number: 1 });
  assert.deepEqual(d.arrays, [{ path: '[].tags', arrays: 2, min: 0, max: 2 }]);
  assert.equal(d.depth, 3);
});

test('json: refuses extreme nesting with a clear message', () => {
  assert.throws(() => json.parse('['.repeat(100000)), /levels deep/);
});

test('diff: random edits rebuild both sides with the fewest edits', () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let t = 0; t < 2000; t++) {
    const make = () => Array.from({ length: rnd(12) }, () => 'abc'[rnd(3)]);
    const a = make();
    const b = make();
    const { ops } = diff.myers(a, b, 1000);
    assert.deepEqual(ops.filter((o) => o.op !== 'add').map((o) => a[o.a]), a);
    assert.deepEqual(ops.filter((o) => o.op !== 'del').map((o) => b[o.b]), b);
    for (const o of ops) if (o.op === 'same') assert.equal(a[o.a], b[o.b]);
    const L = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) L[i][j] = a[i - 1] === b[j - 1] ? L[i - 1][j - 1] + 1 : Math.max(L[i - 1][j], L[i][j - 1]);
    assert.equal(ops.filter((o) => o.op === 'same').length, L[a.length][b.length]);
  }
});

test('diff: finds the first difference and marks characters', () => {
  const d = diff.compare('one\nhello world\nx', 'one\nhello wOrld\nx');
  assert.deepEqual(d.first, { line: 2, column: 8, side: 'A' });
  assert.deepEqual(d.rows[1].aParts, [{ text: 'hello w', changed: false }, { text: 'o', changed: true }, { text: 'rld', changed: false }]);
  assert.deepEqual(d.stats, { changed: 1, removed: 0, added: 0 });
});

test('diff: options and look-alike text', () => {
  assert.equal(diff.compare('A b', 'a  B', { ignoreCase: true, ignoreSpace: true }).equal, true);
  assert.equal(diff.compare('A b', 'a  B').equal, false);
  assert.equal(diff.compare('a', 'a').exact, true);
  assert.equal(diff.compare('\u00e9', 'e\u0301').sameWhenNormalized, true);
});

test('diff: very different large texts finish', () => {
  const d = diff.compare(Array.from({ length: 20000 }, (_, i) => 'a' + i).join('\n'), Array.from({ length: 20000 }, (_, i) => 'b' + i).join('\n'));
  assert.equal(d.approximate, true);
  assert.equal(d.rows.length, 20000);
});

test('base64: matches Node in both directions', () => {
  for (const s of ['', 'a', 'ab', 'abc', 'héllo 👋 日本', 'x'.repeat(100001), '???>>>']) {
    assert.equal(base64.encode(s).output, Buffer.from(s).toString('base64'));
    const url = base64.encode(s, { urlSafe: true }).output;
    assert.equal(url, Buffer.from(s).toString('base64url'));
    assert.equal(base64.decode(url).text, s);
  }
});

test('base64: line breaks, data URLs, binary and errors', () => {
  assert.equal(base64.decode('aGVs\nbG8=').text, 'hello');
  assert.equal(base64.decode('data:text/plain;base64,aGVsbG8=').text, 'hello');
  assert.equal(base64.decode('/9j/4A==').text, null);
  assert.throws(() => base64.decode('aGVs*G8='), /"\*" at character 5/);
  assert.throws(() => base64.decode('aGVsb'), /missing or extra/);
  assert.throws(() => base64.decode('YQ==YQ=='), /joined together/);
  assert.equal(base64.hex(new Uint8Array([72, 105, 0])), '00000000  48 69 00' + ' '.repeat(41) + 'Hi.');
});

test('stringify: round trips any text and matches JSON.stringify', () => {
  for (const s of ['', 'a "b" \\ \n\t\r\b\f\u0001 é 👋 \ud800 /', '{"a":1}', 'C:\\new\\table', '  spaced  ', '"', '"a" and "b"']) {
    const { output } = stringify.stringify(s);
    assert.equal(output, JSON.stringify(s));
    assert.equal(stringify.unstringify(output).text, s);
  }
});

test('stringify: minifies only JSON objects and arrays, without changing numbers', () => {
  assert.equal(stringify.stringify('{\n "id": 12345678901234567890, "p": 1.0 }', { minify: true }).output, '"{\\"id\\":12345678901234567890,\\"p\\":1.0}"');
  assert.equal(stringify.stringify('{ not json', { minify: true }).output, '"{ not json"');
  assert.equal(stringify.stringify(' 1 ', { minify: true }).output, '" 1 "');
});

test('unstringify: accepts missing quotes and stray line breaks', () => {
  assert.equal(stringify.unstringify('{\\"a\\":\\"x\\/y\\u0041\\"}').text, '{"a":"x/yA"}');
  assert.equal(stringify.unstringify(' "one\\ntwo\nthree" \n').text, 'one\ntwo\nthree');
  assert.equal(stringify.unstringify('"{\\"a\\":1}"').json.type, 'object');
});

test('unstringify: spots double escaping', () => {
  const twice = JSON.stringify(JSON.stringify('{"a":1}'));
  const r = stringify.unstringify(twice);
  assert.equal(r.again, true);
  assert.equal(stringify.unstringify(r.text).text, '{"a":1}');
  assert.equal(stringify.unstringify('"plain"').again, false);
});

test('unstringify: explains errors', () => {
  assert.throws(() => stringify.unstringify('{"a": 1}'), /already plain JSON/);
  assert.throws(() => stringify.unstringify('ok\nab"c'), /Line 2, column 3/);
  assert.throws(() => stringify.unstringify('"\\x"'), /not a valid escape/);
  assert.throws(() => stringify.unstringify('"\\u12"'), /four hex/);
  assert.throws(() => stringify.unstringify('abc\\'), /middle of an escape/);
});
