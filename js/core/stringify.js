// Turns text into an escaped JSON string and back.
(function () {
  'use strict';
  const FL = (globalThis.FormatLab = globalThis.FormatLab || {});
  const ESCAPES = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };

  // The parsed JSON when text is an object or array, otherwise null.
  function container(text) {
    if (!/^\ufeff?\s*[[{]/.test(text)) return null;
    try { return FL.json.parse(text); } catch (e) {
      if (e.pos === undefined) throw e;
      return null;
    }
  }

  function stringify(text, { minify = false } = {}) {
    const root = minify ? container(text) : null;
    return { output: JSON.stringify(root ? FL.json.format(root, { indent: '' }) : text), minified: !!root };
  }

  // Removes one level of escaping. The outer quotes may be missing, and real
  // line breaks and tabs are accepted because copying often adds them.
  function unstringify(input) {
    const trimmed = input.trim();
    const quoted = trimmed.length > 1 && trimmed[0] === '"' && trimmed.endsWith('"') && /\\*$/.exec(trimmed.slice(-1000, -1))[0].length % 2 === 0;
    if (!quoted && container(input)) throw new Error('This is already plain JSON, so there is nothing to undo.');
    const start = quoted ? input.indexOf('"') + 1 : 0;
    const end = quoted ? input.lastIndexOf('"') : input.length;
    const fail = (pos, message) => {
      const before = input.slice(0, pos);
      throw new Error(`Line ${before.split('\n').length}, column ${pos - before.lastIndexOf('\n')}: ${message}`);
    };
    const out = [];
    let from = start;
    for (let i = start; i < end; i++) {
      const c = input[i];
      if (c === '"') fail(i, 'this double quote is not escaped. Paste the whole string, from its first quote to its last.');
      if (c !== '\\') continue;
      out.push(input.slice(from, i));
      const e = i + 1 < end ? input[i + 1] : '';
      if (e === 'u') {
        const code = input.slice(i + 2, Math.min(i + 6, end));
        if (!/^[0-9a-fA-F]{4}$/.test(code)) fail(i, '\\u must be followed by four hex digits.');
        out.push(String.fromCharCode(parseInt(code, 16)));
        i += 5;
      } else if (e && Object.hasOwn(ESCAPES, e)) {
        out.push(ESCAPES[e]);
        i += 1;
      } else fail(i, e ? `"\\${e}" is not a valid escape.` : 'the text ends in the middle of an escape.');
      from = i + 1;
    }
    out.push(input.slice(from, end));
    const text = out.join('');
    let again = false;
    if (/^\s*"[^]*"\s*$/.test(text)) {
      try { JSON.parse(text); again = true; } catch { /* ordinary text in quotes */ }
    }
    return { text, json: container(text), again };
  }

  FL.stringify = { stringify, unstringify };
})();
