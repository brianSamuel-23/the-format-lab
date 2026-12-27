// Strict JSON parser that keeps every number and string exactly as written.
// JSON.parse would turn 12345678901234567890 into 12345678901234567000,
// 1.0 into 1, and silently drop duplicate keys.
(function () {
  'use strict';
  const FL = (globalThis.FormatLab = globalThis.FormatLab || {});
  const MAX_DEPTH = 1000;

  class JsonError extends Error {
    constructor(message, pos, text) {
      super(message);
      this.pos = pos;
      const before = text.slice(0, pos);
      this.line = before.split('\n').length;
      this.column = pos - before.lastIndexOf('\n');
    }
  }

  function parse(text) {
    let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
    const fail = (message, pos = i) => { throw new JsonError(message, pos, text); };
    const show = (c) => (c === undefined ? 'end of text' : `"${c}"`);
    const number = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
    const word = /[\p{L}\p{N}_$]+/uy;

    function space() {
      for (;;) {
        const c = text.charCodeAt(i);
        if (c === 32 || c === 10 || c === 13 || c === 9) i++;
        else break;
      }
      if (text[i] === '/' && (text[i + 1] === '/' || text[i + 1] === '*')) fail('Comments are not allowed in JSON.');
    }

    function string() {
      const start = i++;
      for (;;) {
        const c = text.charCodeAt(i);
        if (c === 34) { i++; break; }
        if (i >= text.length) fail('This text is never closed with a double quote.', start);
        if (c < 32) fail(c === 10 ? 'Line break inside quoted text. Close the quote or write \\n.' : 'Unescaped control character inside quoted text.');
        if (c === 92) {
          const e = text[i + 1];
          if (e === 'u') {
            if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 2, i + 6))) fail('\\u must be followed by four hex digits.');
            i += 6;
          } else if (e !== undefined && '"\\/bfnrt'.includes(e)) i += 2;
          else fail(`"\\${e === undefined ? '' : e}" is not a valid escape.`);
        } else i++;
      }
      return text.slice(start, i);
    }

    function value(depth) {
      if (depth > MAX_DEPTH) fail(`Nested more than ${MAX_DEPTH} levels deep.`);
      const c = text[i];
      if (c === '"') return { type: 'string', raw: string() };
      if (c === '{') {
        const entries = [];
        i++; space();
        if (text[i] === '}') { i++; return { type: 'object', entries }; }
        for (;;) {
          if (text[i] !== '"') {
            if (text[i] === undefined) fail('The text ends before this object is closed with "}".');
            fail(text[i] === "'" ? 'Use double quotes around keys, not single quotes.' : `Expected a key in double quotes, found ${show(text[i])}.`);
          }
          const raw = string();
          space();
          if (text[i] !== ':') fail(`Expected ":" after the key, found ${show(text[i])}.`);
          i++; space();
          entries.push({ raw, key: raw.includes('\\') ? JSON.parse(raw) : raw.slice(1, -1), value: value(depth + 1) });
          space();
          if (text[i] === '}') { i++; return { type: 'object', entries }; }
          if (text[i] !== ',') fail(`Expected "," or "}", found ${show(text[i])}.`);
          const comma = i++;
          space();
          if (text[i] === '}') fail('Extra comma before "}".', comma);
        }
      }
      if (c === '[') {
        const items = [];
        i++; space();
        if (text[i] === ']') { i++; return { type: 'array', items }; }
        for (;;) {
          items.push(value(depth + 1));
          space();
          if (text[i] === ']') { i++; return { type: 'array', items }; }
          if (text[i] !== ',') fail(`Expected "," or "]", found ${show(text[i])}.`);
          const comma = i++;
          space();
          if (text[i] === ']') fail('Extra comma before "]".', comma);
        }
      }
      if (c === '-' || (c >= '0' && c <= '9')) {
        number.lastIndex = i;
        const m = number.exec(text);
        const next = m && text[i + m[0].length];
        if (!m || (next && /[\w.+-]/.test(next))) fail('This is not a valid JSON number.');
        i += m[0].length;
        return { type: 'number', raw: m[0] };
      }
      if (c === undefined) fail('The text ends where a value is expected.');
      if (c === "'") fail('Use double quotes around text, not single quotes.');
      word.lastIndex = i;
      const w = word.exec(text);
      if (w) {
        if (w[0] === 'true' || w[0] === 'false') { i += w[0].length; return { type: 'boolean', raw: w[0] }; }
        if (w[0] === 'null') { i += 4; return { type: 'null', raw: 'null' }; }
        fail(`"${w[0].slice(0, 40)}" is not a JSON value. Text needs double quotes.`);
      }
      return fail(`Expected a value, found ${show(c)}.`);
    }

    space();
    const root = value(1);
    space();
    if (i < text.length) fail('There is extra content after the end of the JSON.');
    return root;
  }

  const byKey = (entries) => [...entries].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));

  // Calls emit(kind, text) for each piece. indent '' gives minified output.
  function write(root, { indent = '  ', sortKeys = false } = {}, emit) {
    const colon = indent ? ': ' : ':';
    const br = (n) => { if (indent) emit('', '\n' + indent.repeat(n)); };
    (function node(v, level) {
      if (v.type === 'object' && v.entries.length) {
        const list = sortKeys ? byKey(v.entries) : v.entries;
        emit('', '{');
        list.forEach((e, n) => {
          if (n) emit('', ',');
          br(level + 1);
          emit('key', e.raw);
          emit('', colon);
          node(e.value, level + 1);
        });
        br(level);
        emit('', '}');
      } else if (v.type === 'array' && v.items.length) {
        emit('', '[');
        v.items.forEach((item, n) => {
          if (n) emit('', ',');
          br(level + 1);
          node(item, level + 1);
        });
        br(level);
        emit('', ']');
      } else if (v.type === 'object') emit('', '{}');
      else if (v.type === 'array') emit('', '[]');
      else emit(v.type, v.raw);
    })(root, 0);
  }

  function format(root, options) {
    const out = [];
    write(root, options, (kind, s) => out.push(s));
    return out.join('');
  }

  // The indented layout as one record per line, for views that fold and search.
  // An "open" line knows its closing line (end), and every line knows the line
  // that contains it (parent, -1 for the root).
  function lines(root, { sortKeys = false } = {}) {
    const out = [];
    (function add(node, key, depth, parent, comma) {
      const list = node.type === 'object' ? node.entries : node.type === 'array' ? node.items : null;
      if (!list || !list.length) {
        out.push({ kind: 'leaf', node, key, depth, parent, comma });
        return;
      }
      const at = out.length;
      const open = { kind: 'open', node, key, depth, parent, comma, end: 0 };
      out.push(open);
      const ordered = sortKeys && node.type === 'object' ? byKey(list) : list;
      ordered.forEach((x, n) => {
        const more = n < ordered.length - 1;
        if (node.type === 'object') add(x.value, x, depth + 1, at, more);
        else add(x, null, depth + 1, at, more);
      });
      open.end = out.length;
      out.push({ kind: 'close', node, key: null, depth, parent, comma });
    })(root, null, 0, -1, false);
    return out;
  }

  // Calls emit(kind, text) for each piece of one line, without its indentation.
  function writeLine(line, emit) {
    const { node } = line;
    const brackets = node.type === 'object' ? '{}' : '[]';
    if (line.key) { emit('key', line.key.raw); emit('', ': '); }
    if (line.kind === 'open') emit('bracket', brackets[0]);
    else if (line.kind === 'close') emit('bracket', brackets[1]);
    else if (node.raw === undefined) emit('bracket', brackets);
    else emit(node.type, node.raw);
    if (line.comma && line.kind !== 'open') emit('', ',');
  }

  // Returns find(raw), which gives the [start, end] ranges to highlight in a key
  // or value as written, or null. Upper and lower case count as the same.
  function matcher(query, { exact = false } = {}) {
    const decode = (raw) => (raw[0] !== '"' ? raw : raw.includes('\\') ? JSON.parse(raw) : raw.slice(1, -1));
    const inner = (raw) => [raw[0] === '"' ? [1, raw.length - 1] : [0, raw.length]];
    if (exact) {
      const wanted = (/^".*"$/s.test(query) ? query.slice(1, -1) : query).toLowerCase();
      return (raw) => (decode(raw).toLowerCase() === wanted ? inner(raw) : null);
    }
    const source = query.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
    const has = new RegExp(source, 'iu');
    const all = new RegExp(source, 'giu');
    return (raw) => {
      if (has.test(raw)) return Array.from(raw.matchAll(all), (m) => [m.index, m.index + m[0].length]);
      return raw[0] === '"' && raw.includes('\\') && has.test(decode(raw)) ? inner(raw) : null;
    };
  }

  // Matching keys and values from top to bottom: [{ line, part: 'key' | 'value' }].
  function search(list, query, { scope = 'all', exact = false } = {}) {
    const matches = [];
    if (!query) return matches;
    const find = matcher(query, { exact });
    list.forEach((l, line) => {
      if (scope !== 'values' && l.key && find(l.key.raw)) matches.push({ line, part: 'key' });
      if (scope !== 'keys' && l.kind === 'leaf' && l.node.raw !== undefined && find(l.node.raw)) matches.push({ line, part: 'value' });
    });
    return matches;
  }

  function describe(root) {
    const info = {
      type: root.type,
      elements: root.type === 'array' ? root.items.length : null,
      elementTypes: {},
      keys: root.type === 'object' ? root.entries.length : null,
      depth: 0,
      counts: { object: 0, array: 0, string: 0, number: 0, boolean: 0, null: 0 },
      totalKeys: 0,
      arrays: [], // nested arrays grouped by path: { path, arrays, min, max }
      duplicates: [], // paths of keys that repeat inside one object
    };
    if (root.type === 'array') for (const v of root.items) info.elementTypes[v.type] = (info.elementTypes[v.type] || 0) + 1;
    const groups = new Map();
    const duplicates = new Set();
    (function visit(v, path, level) {
      info.counts[v.type]++;
      if (v.type !== 'object' && v.type !== 'array') return;
      info.depth = Math.max(info.depth, level);
      if (v.type === 'array') {
        if (level > 1) {
          const n = v.items.length;
          const g = groups.get(path);
          if (g) { g.arrays++; g.min = Math.min(g.min, n); g.max = Math.max(g.max, n); }
          else groups.set(path, { path, arrays: 1, min: n, max: n });
        }
        for (const item of v.items) visit(item, path + '[]', level + 1);
        return;
      }
      const seen = new Set();
      for (const e of v.entries) {
        info.totalKeys++;
        const simple = /^[\p{L}_$][\p{L}\p{N}_$-]*$/u.test(e.key);
        const p = simple ? (path ? path + '.' : '') + e.key : `${path}[${e.raw}]`;
        if (seen.has(e.key)) duplicates.add(p);
        seen.add(e.key);
        visit(e.value, p, level + 1);
      }
    })(root, '', 1);
    info.arrays = [...groups.values()];
    info.duplicates = [...duplicates];
    return info;
  }

  FL.json = { parse, write, format, lines, writeLine, matcher, search, describe };
})();
