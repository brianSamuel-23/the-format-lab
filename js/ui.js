// Shared page helpers. Pasted data only ever reaches the page as plain text
// (textContent or value), so markup inside it can never run.
(function () {
  'use strict';
  const FL = (globalThis.FormatLab = globalThis.FormatLab || {});
  FL.tools = [];

  // A tool is { id, name, glyph, description, mount(element) }.
  FL.register = (tool) => FL.tools.push(tool);

  function h(tag, props = {}, ...children) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
      else if (v === true) el.setAttribute(k, '');
      else if (v !== false && v != null) el.setAttribute(k, v);
    }
    el.append(...children.filter((c) => c != null));
    return el;
  }

  const num = (n) => n.toLocaleString('en-US');
  const plural = (n, one, many = one + 's') => `${num(n)} ${n === 1 ? one : many}`;
  const size = (n) => (n < 1024 ? plural(n, 'byte') : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);
  const byteLength = (s) => new Blob([s]).size;

  function announce(message) { document.getElementById('live').textContent = message; }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch { /* use the older way */ }
    const t = h('textarea', { class: 'sr' });
    t.value = text;
    document.body.append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  }

  function copyButton(getText) {
    const b = h('button', { type: 'button', class: 'btn', onclick: async () => {
      const message = (await copy(getText())) ? 'Copied' : 'Copy failed';
      b.textContent = message;
      announce(message);
      setTimeout(() => { b.textContent = 'Copy'; }, 1400);
    } }, 'Copy');
    b.disabled = true;
    return b;
  }

  let ids = 0;

  function pane(label, body, ...actions) {
    return h('section', { class: 'pane' }, h('header', { class: 'pane-head' }, h('h3', {}, label), h('div', { class: 'actions' }, ...actions)), body);
  }

  // spellcheck and the rest stay off because some browsers and extensions
  // send text to a server to check it.
  function input(label, placeholder, onchange) {
    const id = `input-${++ids}`;
    const area = h('textarea', { id, placeholder, 'aria-label': label, spellcheck: 'false', autocomplete: 'off', autocorrect: 'off', autocapitalize: 'off', writingsuggestions: 'false', 'data-gramm': 'false', wrap: 'off' });
    let timer;
    area.addEventListener('input', () => {
      clearTimeout(timer);
      timer = setTimeout(onchange, area.value.length > 200000 ? 400 : 80);
    });
    const clear = h('button', { type: 'button', class: 'btn', onclick: () => { area.value = ''; onchange(); area.focus(); } }, 'Clear');
    return { area, el: pane(label, area, clear) };
  }

  function choice(legend, options, onchange, extra = '') {
    const name = `choice-${++ids}`;
    const el = h('fieldset', { class: `choice ${extra}` }, h('legend', { class: 'sr' }, legend));
    options.forEach(([value, text], i) => el.append(h('label', {}, h('input', { type: 'radio', name, value, checked: i === 0, autocomplete: 'off', onchange }), h('span', {}, text))));
    return {
      el,
      get value() { return el.querySelector('input:checked').value; },
      set value(v) { for (const r of el.querySelectorAll('input')) r.checked = r.value === v; },
    };
  }

  function toggle(text, onchange) {
    const box = h('input', { type: 'checkbox', autocomplete: 'off', onchange });
    return { box, el: h('label', { class: 'toggle' }, box, text) };
  }

  Object.assign(FL, { ui: { h, num, plural, size, byteLength, announce, copyButton, pane, input, choice, toggle } });
})();
