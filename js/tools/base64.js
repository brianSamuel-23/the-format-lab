(function () {
  'use strict';
  const { base64, ui } = FormatLab;
  const { h, plural, size, num } = ui;

  FormatLab.register({
    id: 'base64',
    name: 'Base64',
    glyph: 'b64',
    description: 'Encode text to Base64 or decode it back. Accents, emoji and other scripts work both ways.',
    mount(el) {
      const mode = ui.choice('Direction', [['encode', 'Encode'], ['decode', 'Decode']], run);
      const urlSafe = ui.toggle('URL-safe (uses - and _, no =)', run);
      const source = ui.input('Input', '', run);
      source.area.setAttribute('wrap', 'soft');
      source.area.classList.add('soft');
      const code = h('pre', { class: 'code wrap', tabindex: '0', 'aria-label': 'Result' });
      const note = h('p', { class: 'note' });
      const copy = ui.copyButton(() => output);
      const reuse = h('button', { type: 'button', class: 'btn', onclick: () => {
        source.area.value = output;
        mode.value = mode.value === 'encode' ? 'decode' : 'encode';
        run();
      } }, 'Use as input');
      const save = h('button', { type: 'button', class: 'btn', onclick: () => {
        const url = URL.createObjectURL(new Blob([bytes]));
        h('a', { href: url, download: 'decoded.bin' }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } }, 'Save as file');
      let output = '';
      let bytes = null;
      el.append(
        h('div', { class: 'options' }, mode.el, urlSafe.el),
        h('div', { class: 'panes' }, source.el, ui.pane('Output', h('div', { class: 'stack' }, code, note), save, reuse, copy)),
      );
      run();

      function run() {
        const encoding = mode.value === 'encode';
        const text = source.area.value;
        output = '';
        bytes = null;
        note.textContent = '';
        code.replaceChildren();
        code.classList.add('wrap');
        urlSafe.el.hidden = !encoding;
        save.hidden = encoding;
        source.area.placeholder = encoding ? 'Type or paste text to encode' : 'Paste Base64 to decode';
        if (encoding ? !text : !text.trim()) {
          code.append(h('p', { class: 'hint' }, encoding ? 'The Base64 appears here.' : 'The decoded text appears here.'));
        } else if (encoding) {
          const r = base64.encode(text, { urlSafe: urlSafe.box.checked });
          output = r.output;
          code.textContent = output;
          note.textContent = `${size(r.bytes)} in, ${size(output.length)} out`;
          if (/\p{Surrogate}/u.test(text)) note.textContent += '. The text has a broken character, which was replaced with \uFFFD.';
        } else decode(text);
        copy.disabled = reuse.disabled = !output;
        save.disabled = !bytes;
      }

      function decode(text) {
        try {
          const r = base64.decode(text);
          bytes = r.bytes;
          if (r.text !== null) {
            output = r.text;
            code.textContent = output;
            note.textContent = `${size(bytes.length)}, ${plural(Array.from(output).length, 'character')}`;
          } else {
            code.classList.remove('wrap');
            code.textContent = base64.hex(bytes);
            note.textContent = `This is not text, so its ${num(bytes.length)} bytes are shown as hex${bytes.length > 4096 ? ' (first 4,096 only)' : ''}. Use "Save as file" to keep it.`;
          }
        } catch (e) {
          code.append(h('div', { class: 'error', role: 'alert' }, h('strong', {}, 'Not valid Base64'), h('p', {}, e.message)));
        }
      }
    },
  });
})();
