(function () {
  'use strict';
  const { stringify, json, ui } = FormatLab;
  const { h, size, byteLength } = ui;

  FormatLab.register({
    id: 'stringify',
    name: 'Stringify',
    glyph: '\\"',
    description: 'Turn JSON or text into one escaped string, or turn an escaped string back into readable content.',
    mount(el) {
      const mode = ui.choice('Direction', [['stringify', 'Stringify'], ['unstringify', 'Unstringify']], run);
      const minify = ui.toggle('Minify JSON first', run);
      const pretty = ui.toggle('Format JSON in the result', run);
      minify.box.checked = pretty.box.checked = true;
      const source = ui.input('Input', '', run);
      const code = h('pre', { class: 'code wrap', tabindex: '0', 'aria-label': 'Result' });
      const note = h('p', { class: 'note' });
      const copy = ui.copyButton(() => output);
      const use = (next) => {
        source.area.value = output;
        mode.value = next;
        run();
      };
      const again = h('button', { type: 'button', class: 'btn', onclick: () => use('unstringify') }, 'Unstringify again');
      const reuse = h('button', { type: 'button', class: 'btn', onclick: () => use(mode.value === 'stringify' ? 'unstringify' : 'stringify') }, 'Use as input');
      let output = '';
      el.append(
        h('div', { class: 'options' }, mode.el, minify.el, pretty.el),
        h('div', { class: 'panes' }, source.el, ui.pane('Output', h('div', { class: 'stack' }, code, note), again, reuse, copy)),
      );
      run();

      function run() {
        const forward = mode.value === 'stringify';
        const text = source.area.value;
        output = '';
        note.textContent = '';
        code.replaceChildren();
        minify.el.hidden = !forward;
        pretty.el.hidden = forward;
        again.hidden = true;
        source.area.placeholder = forward ? 'Paste JSON or any text' : 'Paste an escaped string, such as "{\\"id\\":1}"';
        if (forward ? !text : !text.trim()) {
          code.append(h('p', { class: 'hint' }, forward ? 'The escaped string appears here.' : 'The readable content appears here.'));
        } else if (forward) {
          const r = stringify.stringify(text, { minify: minify.box.checked });
          output = r.output;
          note.textContent = `${r.minified ? 'JSON, minified first' : 'Kept exactly as pasted'} · ${size(byteLength(output))}`;
        } else {
          try {
            const r = stringify.unstringify(text);
            const format = r.json && pretty.box.checked;
            output = format ? json.format(r.json, { indent: '  ' }) : r.text;
            note.textContent = `${r.again ? 'The result is still an escaped string' : format ? 'JSON, formatted' : r.json ? 'JSON' : 'Text'} · ${size(byteLength(output))}`;
            again.hidden = !r.again;
          } catch (e) {
            code.append(h('div', { class: 'error', role: 'alert' }, h('strong', {}, 'Could not unstringify this'), h('p', {}, e.message)));
          }
        }
        if (output) code.textContent = output;
        copy.disabled = reuse.disabled = !output;
      }
    },
  });
})();
