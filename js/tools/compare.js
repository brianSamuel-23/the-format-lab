(function () {
  'use strict';
  const { diff, ui } = FormatLab;
  const { h, num, plural } = ui;
  const CONTEXT = 3;
  const PAGE = 1000; // Rows drawn at a time.
  // Characters you cannot see or that pass for a normal space.
  const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u007f-\u00a0\u00ad\u061c\u1680\u180e\u2000-\u200f\u2028-\u202f\u205f-\u206f\u3000\ufeff]/u;

  function appendText(el, text, changed) {
    let plain = '';
    const flush = () => { if (plain) el.append(plain); plain = ''; };
    for (const c of text) {
      if (HIDDEN.test(c)) {
        flush();
        const code = `U+${c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0')}`;
        el.append(h('span', { class: 'hidden-char', title: 'Hidden character' }, code));
      } else if (changed && c === ' ') plain += '·';
      else if (changed && c === '\t') plain += '→\t';
      else plain += c;
    }
    flush();
  }

  function side(row, key) {
    const parts = row[`${key}Parts`];
    const line = row[key];
    const mark = line === undefined || row.type === 'same' ? '' : key === 'a' ? '−' : '+';
    const text = h('span', { class: 'line' });
    for (const p of parts || []) {
      if (!p.changed) appendText(text, p.text, false);
      else if (p.text) {
        const m = h('mark', {});
        appendText(m, p.text, true);
        text.append(m);
      }
    }
    const state = line === undefined ? 'void' : row.type === 'same' ? '' : key === 'a' ? 'del' : 'add';
    return h('div', { class: `cell ${state}` }, h('span', { class: 'no' }, line === undefined ? '' : num(line + 1)), h('span', { class: 'sign' }, mark), text);
  }

  FormatLab.register({
    id: 'compare',
    name: 'String comparison',
    glyph: 'A≠B',
    description: 'Find every difference between two texts, down to the character. Hidden characters are shown by their code.',
    mount(el) {
      const a = ui.input('Text A', 'Paste the first text here', run);
      const b = ui.input('Text B', 'Paste the second text here', run);
      const ignoreCase = ui.toggle('Ignore upper and lower case', run);
      const ignoreSpace = ui.toggle('Ignore spaces and tabs', run);
      const swap = h('button', { type: 'button', class: 'btn', onclick: () => {
        [a.area.value, b.area.value] = [b.area.value, a.area.value];
        run();
      } }, 'Swap A and B');
      const verdict = h('div', { class: 'verdict' });
      const rows = h('div', { class: 'rows', tabindex: '0', 'aria-label': 'Differences' });
      el.append(
        h('div', { class: 'options' }, ignoreCase.el, ignoreSpace.el, swap),
        h('div', { class: 'compare' }, h('div', { class: 'panes' }, a.el, b.el), ui.pane('Result', h('div', { class: 'result' }, verdict, rows))),
      );
      run();

      function run() {
        const A = a.area.value;
        const B = b.area.value;
        verdict.replaceChildren();
        rows.replaceChildren();
        verdict.className = 'verdict';
        if (!A || !B) {
          verdict.append(h('p', { class: 'hint' }, A || B ? `Paste ${A ? 'text B' : 'text A'} to compare.` : 'Paste both texts to compare them.'));
          return;
        }
        const d = diff.compare(A, B, { ignoreCase: ignoreCase.box.checked, ignoreSpace: ignoreSpace.box.checked });
        const count = (s) => plural(Array.from(s).length, 'character');
        const { changed, removed, added } = d.stats;
        verdict.classList.add(d.equal ? 'equal' : 'different');
        const title = d.exact ? 'Identical' : d.equal ? 'Same, apart from what you chose to ignore' : 'Different';
        const facts = d.equal ? [] : [
          changed && `${plural(changed, 'line')} changed`,
          removed && `${plural(removed, 'line')} only in A`,
          added && `${plural(added, 'line')} only in B`,
          `first difference at line ${num(d.first.line)}, column ${num(d.first.column)} of ${d.first.side}`,
        ].filter(Boolean);
        verdict.append(h('strong', {}, title), h('span', {}, [...facts, `A has ${count(A)}`, `B has ${count(B)}`].join(' · ')));
        if (d.sameWhenNormalized) verdict.append(h('p', {}, 'These look the same on screen, but some characters are stored in different ways, such as an accented letter saved as one character or two.'));
        if (d.approximate) verdict.append(h('p', {}, 'These texts differ too much to match line by line, so the part that differs is shown as replaced.'));
        if (!d.exact) draw(d.rows);
      }

      // Long unchanged stretches are folded, and long results are drawn in steps.
      function draw(all) {
        const items = [];
        for (let i = 0; i < all.length;) {
          if (all[i].type !== 'same') { items.push(all[i++]); continue; }
          let end = i;
          while (end < all.length && all[end].type === 'same') end++;
          const from = i === 0 ? i : i + CONTEXT;
          const to = end === all.length ? end : end - CONTEXT;
          const folded = to - from > 3;
          for (let n = i; n < end; n++) {
            if (folded && n === from) { items.push({ fold: all.slice(from, to) }); n = to - 1; }
            else items.push(all[n]);
          }
          i = end;
        }
        const more = (list, start) => {
          const frag = document.createDocumentFragment();
          for (const r of list.slice(start, start + PAGE)) {
            if (r.fold) {
              const btn = h('button', { type: 'button', class: 'fold', onclick: () => btn.replaceWith(more(r.fold, 0)) }, `Show ${plural(r.fold.length, 'unchanged line')}`);
              frag.append(btn);
            } else frag.append(h('div', { class: 'row' }, side(r, 'a'), side(r, 'b')));
          }
          const left = list.length - start - PAGE;
          if (left > 0) {
            const btn = h('button', { type: 'button', class: 'fold', onclick: () => btn.replaceWith(more(list, start + PAGE)) }, `Show more (${num(left)} left)`);
            frag.append(btn);
          }
          return frag;
        };
        rows.append(more(items, 0));
      }
    },
  });
})();
