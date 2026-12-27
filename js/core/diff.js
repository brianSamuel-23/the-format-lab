// Line-by-line comparison with character detail, based on the Myers algorithm.
(function () {
  'use strict';
  const FL = (globalThis.FormatLab = globalThis.FormatLab || {});

  // Returns [{ op: 'same' | 'del' | 'add', a, b }] where a and b are indexes.
  // Past maxD edits it stops looking and reports the rest as replaced.
  function myers(a, b, maxD) {
    const ops = [];
    let start = 0;
    let endA = a.length;
    let endB = b.length;
    while (start < endA && start < endB && a[start] === b[start]) { ops.push({ op: 'same', a: start, b: start }); start++; }
    while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
    const N = endA - start;
    const M = endB - start;
    const middle = [];
    let approximate = false;

    if (N && M) {
      const limit = Math.min(N + M, maxD);
      const off = limit + 1;
      const V = new Int32Array(2 * limit + 3);
      const trace = [];
      let found = -1;
      for (let d = 0; d <= limit && found < 0; d++) {
        trace.push(V.slice(off - d - 1, off + d + 2)); // index k + d + 1
        for (let k = -d; k <= d; k += 2) {
          let x = k === -d || (k !== d && V[off + k - 1] < V[off + k + 1]) ? V[off + k + 1] : V[off + k - 1] + 1;
          while (x < N && x - k < M && a[start + x] === b[start + x - k]) x++;
          V[off + k] = x;
          if (x >= N && x - k >= M) { found = d; break; }
        }
      }
      if (found >= 0) {
        let x = N;
        let y = M;
        for (let d = found; d >= 0; d--) {
          const v = trace[d];
          const at = (k) => v[k + d + 1];
          const k = x - y;
          const down = k === -d || (k !== d && at(k - 1) < at(k + 1));
          const pk = down ? k + 1 : k - 1;
          const px = d === 0 ? 0 : at(pk);
          const py = d === 0 ? 0 : px - pk;
          while (x > px && y > py) { x--; y--; middle.push({ op: 'same', a: start + x, b: start + y }); }
          if (d > 0) {
            if (down) { y--; middle.push({ op: 'add', b: start + y }); }
            else { x--; middle.push({ op: 'del', a: start + x }); }
          }
        }
        middle.reverse();
      } else approximate = true;
    }
    if (!N || !M || approximate) {
      for (let i = start; i < endA; i++) middle.push({ op: 'del', a: i });
      for (let i = start; i < endB; i++) middle.push({ op: 'add', b: i });
    }
    for (const m of middle) ops.push(m);
    for (let i = 0; endA + i < a.length; i++) ops.push({ op: 'same', a: endA + i, b: endB + i });
    return { ops, approximate };
  }

  // Splits a pair of lines into [{ text, changed }] for each side.
  function characters(lineA, lineB, { ignoreCase, ignoreSpace }, always) {
    const a = Array.from(lineA);
    const b = Array.from(lineB);
    const fold = (list) => (ignoreCase ? list.map((c) => c.toLowerCase()) : list);
    const { ops, approximate } = myers(fold(a), fold(b), 600);
    const same = ops.filter((o) => o.op === 'same').length;
    if (approximate || (!always && (2 * same) / (a.length + b.length) < 0.35)) {
      return { a: [{ text: lineA, changed: true }], b: [{ text: lineB, changed: true }] };
    }
    const push = (parts, text, changed) => {
      if (changed && ignoreSpace && /^\s$/.test(text)) changed = false;
      const last = parts[parts.length - 1];
      if (last && last.changed === changed) last.text += text;
      else parts.push({ text, changed });
    };
    const left = [];
    const right = [];
    for (const o of ops) {
      if (o.op !== 'add') push(left, a[o.a], o.op === 'del');
      if (o.op !== 'del') push(right, b[o.b], o.op === 'add');
    }
    return { a: left, b: right };
  }

  function compare(textA, textB, options = {}) {
    const a = textA.split('\n');
    const b = textB.split('\n');
    const ids = new Map();
    const id = (line) => {
      if (options.ignoreSpace) line = line.replace(/\s+/g, '');
      if (options.ignoreCase) line = line.toLowerCase();
      if (!ids.has(line)) ids.set(line, ids.size);
      return ids.get(line);
    };
    const { ops, approximate } = myers(a.map(id), b.map(id), 2000);
    const rows = [];
    const stats = { changed: 0, removed: 0, added: 0 };
    let first = null;
    let detail = 0;
    let dels = [];
    let adds = [];
    const flush = () => {
      for (let i = 0; i < Math.max(dels.length, adds.length); i++) {
        const row = { type: 'changed', a: dels[i], b: adds[i] };
        if (row.a === undefined) { row.type = 'added'; row.bParts = [{ text: b[row.b], changed: true }]; }
        else if (row.b === undefined) { row.type = 'removed'; row.aParts = [{ text: a[row.a], changed: true }]; }
        else if (detail++ < 1000) {
          const parts = characters(a[row.a], b[row.b], options, a.length === 1 && b.length === 1);
          row.aParts = parts.a;
          row.bParts = parts.b;
        } else {
          row.aParts = [{ text: a[row.a], changed: true }];
          row.bParts = [{ text: b[row.b], changed: true }];
        }
        stats[row.type]++;
        if (!first) {
          // Common characters before the first change on either side.
          const lead = (parts) => (parts && parts.length ? (parts[0].changed ? 0 : parts[0].text.length) : 0);
          const col = row.type === 'changed' ? Math.min(lead(row.aParts), lead(row.bParts)) : 0;
          first = { line: (row.a !== undefined ? row.a : row.b) + 1, column: col + 1, side: row.a !== undefined ? 'A' : 'B' };
        }
        rows.push(row);
      }
      dels = [];
      adds = [];
    };
    for (const o of ops) {
      if (o.op === 'del') dels.push(o.a);
      else if (o.op === 'add') adds.push(o.b);
      else {
        flush();
        rows.push({ type: 'same', a: o.a, b: o.b, aParts: [{ text: a[o.a], changed: false }], bParts: [{ text: b[o.b], changed: false }] });
      }
    }
    flush();
    return {
      rows,
      stats,
      first,
      approximate,
      equal: !first,
      exact: textA === textB,
      // Looks the same on screen but uses different code points, such as é written two ways.
      sameWhenNormalized: textA !== textB && textA.normalize('NFC') === textB.normalize('NFC'),
    };
  }

  FL.diff = { compare, myers };
})();
