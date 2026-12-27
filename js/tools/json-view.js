// Read-only JSON view with folding and search. Only the rows on screen are in
// the page, so large files stay quick.
(function () {
  'use strict';
  const { json, ui } = FormatLab;
  const { h, num, plural } = ui;
  const ROW = 20; // Pixels. Must match .jv-row in styles.css.
  const EXTRA = 40; // Rows drawn above and below the visible ones.
  const DRAW_ALL = 600; // Shorter documents are drawn whole, so selecting text is easy.
  const MAX_HEIGHT = 15e6; // Browsers cannot lay out much taller elements.
  const COLOR_LIMIT = 40000; // Pieces, for the minified layout.

  FormatLab.createJsonView = function createJsonView() {
    let root = null;
    let output = '';
    let indent = '';
    let list = []; // every line
    let visible = []; // indexes into list, without folded lines
    let folded = new Set(); // JSON nodes, so folds survive sorting and layout changes
    let matches = [];
    let current = -1;
    let find = null;
    let marks = []; // highlighted elements by match, minified layout only
    let drawn = null;
    let timer;

    const box = h('input', { type: 'search', class: 'jv-search', placeholder: 'Search', 'aria-label': 'Search the JSON', spellcheck: 'false', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off' });
    const scope = ui.choice('Search in', [['all', 'All'], ['keys', 'Keys'], ['values', 'Values']], () => search(), 'small');
    const exact = ui.toggle('Whole match', () => search());
    const count = h('span', { class: 'jv-count', role: 'status' });
    const prev = h('button', { type: 'button', class: 'btn', 'aria-label': 'Previous match', onclick: () => step(-1) }, '↑');
    const next = h('button', { type: 'button', class: 'btn', 'aria-label': 'Next match', onclick: () => step(1) }, '↓');
    const collapse = h('button', { type: 'button', class: 'btn', onclick: () => foldAll(true) }, 'Collapse all');
    const expand = h('button', { type: 'button', class: 'btn', onclick: () => foldAll(false) }, 'Expand all');
    const bar = h('div', { class: 'jv-bar', role: 'search' }, box, prev, next, count, scope.el, exact.el);
    const rows = h('div', { class: 'jv-window' });
    const sizer = h('div', { class: 'jv-size' }, rows);
    const scroller = h('div', { class: 'jv-lines', tabindex: '0', role: 'region', 'aria-label': 'Formatted JSON' }, sizer);
    const code = h('pre', { class: 'code', tabindex: '0', 'aria-label': 'Minified JSON' });
    const el = h('div', { class: 'jv' }, bar, scroller, code);

    box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(search, list.length > 50000 ? 300 : 80); });
    box.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); step(e.shiftKey ? -1 : 1); }
      if (e.key === 'Escape' && box.value) { e.preventDefault(); box.value = ''; search(); }
    });
    // The browser's own search cannot see rows that are not drawn. Pressing the
    // shortcut again inside the box still opens it.
    document.addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'f' && root && el.offsetParent && document.activeElement !== box) {
        e.preventDefault();
        box.focus();
        box.select();
      }
    });
    scroller.addEventListener('scroll', () => draw());
    rows.addEventListener('click', (e) => {
      const button = e.target.closest('[data-line]');
      if (button) toggle(Number(button.dataset.line));
    });
    new ResizeObserver(() => draw()).observe(scroller);
    message('');

    function message(content) {
      root = null;
      list = [];
      matches = [];
      bar.hidden = scroller.hidden = true;
      code.hidden = false;
      code.classList.remove('wrap');
      code.replaceChildren(content);
      collapse.disabled = expand.disabled = true;
    }

    function show(newRoot, text, options) {
      if (newRoot !== root) { folded = new Set(); scroller.scrollTop = scroller.scrollLeft = 0; }
      root = newRoot;
      output = text;
      indent = options.indent;
      list = json.lines(root, options);
      bar.hidden = false;
      scroller.hidden = !indent;
      code.hidden = !!indent;
      code.replaceChildren();
      code.classList.add('wrap');
      collapse.disabled = expand.disabled = !indent || !list.some((l) => l.kind === 'open');
      layout();
      search(true);
    }

    function layout() {
      visible = [];
      for (let i = 0; i < list.length; i++) {
        visible.push(i);
        if (list[i].kind === 'open' && folded.has(list[i].node)) i = list[i].end;
      }
    }

    function foldAll(on) {
      folded = new Set();
      // The outermost level stays open so there is something to look at.
      if (on) for (const l of list) if (l.kind === 'open' && l.depth > 0) folded.add(l.node);
      layout();
      scroller.scrollTop = 0;
      draw(true);
    }

    function toggle(line) {
      const { node } = list[line];
      if (!folded.delete(node)) folded.add(node);
      layout();
      draw(true);
      rows.querySelector(`.jv-fold[data-line="${line}"]`)?.focus({ preventScroll: true });
    }

    function search(keep) {
      clearTimeout(timer);
      const options = { scope: scope.value, exact: exact.box.checked };
      find = box.value ? json.matcher(box.value, options) : null;
      matches = json.search(list, box.value, options);
      current = !matches.length ? -1 : keep === true && current >= 0 ? Math.min(current, matches.length - 1) : 0;
      if (!indent) drawMinified();
      refresh();
    }

    function step(by) {
      if (!matches.length) return;
      current = (current + by + matches.length) % matches.length;
      refresh();
    }

    function refresh() {
      prev.disabled = next.disabled = !matches.length;
      count.textContent = !box.value ? '' : matches.length ? `${num(current + 1)} of ${num(matches.length)}` : 'No matches';
      if (!indent) {
        marks.forEach((group, i) => group.forEach((m) => m.classList.toggle('now', i === current)));
        if (box.value && marks[current]) reveal(code, marks[current][0], 0);
        if (matches.length && !marks.length) count.textContent += '. Pick an indented layout to see them';
        return;
      }
      if (current >= 0) {
        const { line } = matches[current];
        let opened = false;
        for (let p = list[line].parent; p >= 0; p = list[p].parent) opened = folded.delete(list[p].node) || opened;
        if (opened) layout();
        const top = rowOf(line) * ROW;
        const { position, factor } = place();
        if (top < position || top + ROW * 2 > position + scroller.clientHeight) scroller.scrollTop = (top - scroller.clientHeight / 2) / factor;
      }
      draw(true);
      const mark = rows.querySelector('mark.now');
      if (mark) reveal(scroller, mark, rows.querySelector('.jv-gutter').offsetWidth + 10);
    }

    // Scrolls only this box, never the page.
    function reveal(area, mark, left) {
      const a = area.getBoundingClientRect();
      const m = mark.getBoundingClientRect();
      if (m.left < a.left + left || m.right > a.right - 16) area.scrollLeft += m.left - a.left - Math.max(left, a.width / 3);
      if (m.top < a.top || m.bottom > a.bottom) area.scrollTop += m.top - a.top - a.height / 2;
    }

    function rowOf(line) {
      let low = 0;
      let high = visible.length - 1;
      while (low < high) {
        const mid = (low + high) >> 1;
        if (visible[mid] < line) low = mid + 1;
        else high = mid;
      }
      return low;
    }

    // Very tall documents are squeezed into MAX_HEIGHT, so one scrolled pixel
    // then moves by more than one pixel of content.
    function place() {
      const full = visible.length * ROW + 24;
      const height = Math.min(full, MAX_HEIGHT);
      const seen = scroller.clientHeight;
      const factor = height < full ? (full - seen) / (height - seen) : 1;
      sizer.style.height = `${height}px`;
      return { position: scroller.scrollTop * factor, factor };
    }

    function draw(force) {
      if (!root || !indent) return;
      const { position } = place();
      const first = Math.min(Math.floor(position / ROW), visible.length - 1);
      const last = Math.min(visible.length, first + Math.ceil(scroller.clientHeight / ROW) + 1);
      if (force || !drawn || first < drawn.from || last > drawn.to) {
        const all = visible.length <= DRAW_ALL;
        drawn = { from: all ? 0 : Math.max(0, first - EXTRA), to: all ? visible.length : Math.min(visible.length, last + EXTRA) };
        const digits = `${String(list.length).length}ch`;
        const now = current >= 0 ? matches[current] : null;
        const out = [];
        for (let i = drawn.from; i < drawn.to; i++) out.push(row(visible[i], digits, now));
        rows.replaceChildren(...out);
      }
      rows.style.transform = `translateY(${scroller.scrollTop - position + drawn.from * ROW}px)`;
    }

    function row(index, digits, now) {
      const line = list[index];
      const isFolded = line.kind === 'open' && folded.has(line.node);
      const number = h('span', {}, String(index + 1));
      number.style.minWidth = digits;
      number.style.textAlign = 'right';
      const size = line.kind === 'open' ? (line.node.type === 'array' ? plural(line.node.items.length, 'element') : plural(line.node.entries.length, 'key')) : '';
      const el = h('div', { class: now && now.line === index ? 'jv-row now' : 'jv-row' }, h('span', { class: 'jv-gutter' }, number,
        line.kind === 'open' ? h('button', { type: 'button', class: 'jv-fold', 'data-line': index, 'aria-expanded': String(!isFolded), 'aria-label': `Line ${index + 1}, ${size}` }) : h('i')));
      for (let d = 0; d < line.depth; d++) el.append(h('span', { class: 'jv-guide' }, indent));
      const bracket = `jv-b${line.depth % 3}`;
      json.writeLine(line, (kind, text) => {
        if (!kind) el.append(text);
        else if (kind === 'bracket') el.append(h('span', { class: bracket }, text));
        else {
          const part = kind === 'key' ? 'key' : 'value';
          el.append(token(kind, text, now && now.line === index && now.part === part));
        }
      });
      if (isFolded) {
        el.append(h('button', { type: 'button', class: 'jv-chip', 'data-line': index, tabindex: '-1' }, size), h('span', { class: bracket }, line.node.type === 'array' ? ']' : '}'), line.comma ? ',' : '');
      }
      return el;
    }

    // A colored key or value with its matches highlighted.
    function token(kind, text, now, group) {
      const span = h('span', { class: `j-${kind}` });
      const wanted = find && (scope.value === 'all' || (scope.value === 'keys') === (kind === 'key'));
      let at = 0;
      for (const [start, end] of (wanted && find(text)) || []) {
        const mark = h('mark', now ? { class: 'now' } : {}, text.slice(start, end));
        span.append(text.slice(at, start), mark);
        if (group) group.push(mark);
        at = end;
      }
      span.append(text.slice(at));
      return span;
    }

    function drawMinified() {
      marks = [];
      if (list.length * 4 > COLOR_LIMIT) {
        if (code.textContent !== output) code.textContent = output;
        return;
      }
      const out = document.createDocumentFragment();
      for (const line of list) {
        json.writeLine(line, (kind, text) => {
          if (!kind) out.append(text.trimEnd());
          else if (kind === 'bracket') out.append(text);
          else {
            const group = [];
            out.append(token(kind, text, false, group));
            if (group.length) marks.push(group);
          }
        });
      }
      code.replaceChildren(out);
    }

    return { el, collapse, expand, show, message };
  };
})();
