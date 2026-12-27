// Sidebar, page switching and theme. Only the theme choice is stored.
(function () {
  'use strict';
  const { tools, ui: { h } } = FormatLab;
  const nav = document.getElementById('nav');
  const main = document.getElementById('main');
  const pages = new Map();

  for (const t of tools) nav.append(h('a', { href: `#${t.id}` }, h('span', { class: 'glyph', 'aria-hidden': 'true' }, t.glyph), t.name));

  // Each tool is built once and then hidden, so your text stays when you switch.
  function show() {
    const tool = tools.find((t) => `#${t.id}` === location.hash) || tools[0];
    if (!pages.has(tool.id)) {
      const body = h('div', { class: 'tool-body' });
      const page = h('article', { class: 'tool' }, h('header', { class: 'tool-head' }, h('h2', {}, tool.name), h('p', {}, tool.description)), body);
      main.append(page);
      pages.set(tool.id, page);
      tool.mount(body);
    }
    for (const [id, page] of pages) page.hidden = id !== tool.id;
    for (const a of nav.children) {
      if (a.getAttribute('href') === `#${tool.id}`) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    }
    document.title = `${tool.name} | The Format Lab`;
  }
  addEventListener('hashchange', show);
  show();

  const button = document.getElementById('theme');
  const system = matchMedia('(prefers-color-scheme: dark)');
  let saved = null;
  try { saved = localStorage.getItem('format-lab-theme'); } catch { /* storage is off */ }
  const isDark = () => (saved ? saved === 'dark' : system.matches);
  function theme() {
    document.documentElement.dataset.theme = isDark() ? 'dark' : 'light';
    button.textContent = isDark() ? 'Use light theme' : 'Use dark theme';
  }
  button.addEventListener('click', () => {
    saved = isDark() ? 'light' : 'dark';
    try { localStorage.setItem('format-lab-theme', saved); } catch { /* storage is off */ }
    theme();
  });
  system.addEventListener('change', theme);
  theme();
})();
