(function () {
  'use strict';
  const { json, ui } = FormatLab;
  const { h, num, plural, size, byteLength } = ui;
  const NAMES = { object: ['object'], array: ['array'], string: ['text value'], number: ['number'], boolean: ['true/false', 'true/false'], null: ['null', 'nulls'] };

  FormatLab.register({
    id: 'json',
    name: 'JSON formatter',
    glyph: '{ }',
    description: 'Format, fold and search JSON, and see what is inside it. Numbers and text stay exactly as pasted.',
    mount(el) {
      const source = ui.input('Input', 'Paste JSON here', run);
      const layout = ui.choice('Layout', [['  ', '2 spaces'], ['    ', '4 spaces'], ['\t', 'Tabs'], ['', 'Minified']], run);
      const sort = ui.toggle('Sort keys A to Z', run);
      const view = FormatLab.createJsonView();
      const info = h('div', { class: 'info' });
      const copy = ui.copyButton(() => output);
      let output = '';
      let parsed = { text: null, root: null };

      el.append(
        h('div', { class: 'options' }, layout.el, sort.el),
        h('div', { class: 'panes with-info' }, source.el, ui.pane('Output', view.el, view.collapse, view.expand, copy), ui.pane('Information', info)),
      );
      run();

      function run() {
        const text = source.area.value;
        output = '';
        info.replaceChildren();
        copy.disabled = true;
        if (!text.trim()) {
          view.message(h('p', { class: 'hint' }, 'The formatted JSON appears here.'));
          info.append(h('p', { class: 'hint' }, 'Element counts, value types and size appear here.'));
          return;
        }
        // The same parsed value is reused when only the layout changes, so folds stay.
        try { if (parsed.text !== text) parsed = { text, root: json.parse(text) }; } catch (e) {
          if (e.pos === undefined) throw e;
          showError(e, text);
          return;
        }
        const { root } = parsed;
        const options = { indent: layout.value, sortKeys: sort.box.checked };
        output = json.format(root, options);
        view.show(root, output, options);
        copy.disabled = false;
        showInfo(json.describe(root), text);
      }

      function showError(e, text) {
        const start = text.lastIndexOf('\n', e.pos - 1) + 1;
        const nl = text.indexOf('\n', e.pos);
        const line = text.slice(Math.max(start, e.pos - 40), nl < 0 ? e.pos + 40 : Math.min(nl, e.pos + 40));
        const caret = e.pos - Math.max(start, e.pos - 40);
        view.message(h('div', { class: 'error', role: 'alert' },
          h('strong', {}, `Not valid JSON: line ${num(e.line)}, column ${num(e.column)}`),
          h('p', {}, e.message),
          h('p', { class: 'excerpt' }, line.slice(0, caret), h('mark', {}, line[caret] || ' '), line.slice(caret + 1)),
          h('button', { type: 'button', class: 'btn', onclick: () => {
            source.area.focus();
            source.area.setSelectionRange(e.pos, Math.min(e.pos + 1, text.length));
            const lineHeight = parseFloat(getComputedStyle(source.area).lineHeight);
            const charWidth = parseFloat(getComputedStyle(source.area).fontSize) * 0.6;
            source.area.scrollLeft = e.column * charWidth - source.area.clientWidth / 2;
            source.area.scrollTop = (e.line - 1) * lineHeight - source.area.clientHeight / 2;
          } }, 'Go to the problem')));
        info.append(h('p', { class: 'hint' }, 'Fix the problem to see the information.'));
      }

      function showInfo(d, text) {
        const kinds = (counts) => Object.entries(counts).filter(([, n]) => n).map(([t, n]) => plural(n, ...NAMES[t]));
        const row = (k, v) => [h('dt', {}, k), h('dd', {}, v)];
        const headline = d.elements !== null ? [num(d.elements), d.elements === 1 ? 'element in this array' : 'elements in this array']
          : d.keys !== null ? [num(d.keys), d.keys === 1 ? 'key in this object' : 'keys in this object'] : null;
        if (headline) info.append(h('p', { class: 'headline' }, h('b', {}, headline[0]), ' ', headline[1]));
        else info.append(h('p', { class: 'headline' }, `A single ${{ string: 'text value', number: 'number', boolean: 'true/false value', null: 'null' }[d.type]}`));
        if (d.elements) info.append(h('p', { class: 'sub' }, `Made of ${kinds(d.elementTypes).join(', ')}`));

        if (d.duplicates.length) {
          info.append(h('div', { class: 'warn' }, h('strong', {}, 'Repeated keys'),
            h('p', {}, 'Most programs keep only the last one. All are kept here.'),
            h('ul', {}, ...d.duplicates.slice(0, 20).map((p) => h('li', {}, p))),
            d.duplicates.length > 20 ? h('p', {}, `and ${num(d.duplicates.length - 20)} more`) : null));
        }

        if (d.arrays.length) {
          info.append(h('h4', {}, 'Arrays inside'), h('ul', { class: 'arrays' }, ...d.arrays.slice(0, 50).map((a) => h('li', {},
            h('code', {}, a.path),
            h('span', {}, a.arrays === 1 ? plural(a.max, 'element')
              : `${num(a.arrays)} arrays, ${a.min === a.max ? num(a.min) : `${num(a.min)} to ${num(a.max)}`} ${a.max === 1 ? 'element' : 'elements'} each`)))),
            d.arrays.length > 50 ? h('p', { class: 'sub' }, `and ${num(d.arrays.length - 50)} more paths`) : '');
        }

        info.append(h('h4', {}, 'Totals'), h('dl', {},
          ...[['object', 'Objects'], ['array', 'Arrays'], ['string', 'Text values'], ['number', 'Numbers'], ['boolean', 'True/false'], ['null', 'Nulls']]
            .filter(([t]) => d.counts[t]).flatMap(([t, label]) => row(label, num(d.counts[t]))),
          ...(d.totalKeys ? row('Keys', num(d.totalKeys)) : []),
          ...(d.depth ? row('Nesting', plural(d.depth, 'level')) : []),
          ...row('Input size', size(byteLength(text))),
          ...row('Output size', size(byteLength(output)))));
      }
    },
  });
})();
