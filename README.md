# The Format Lab

A private set of text tools. Open `index.html` in a browser. There is nothing to install and no server.

It can also be served by GitHub Pages at <https://briansamuel-23.github.io/the-format-lab/>. Pages publishes the files on the `main` branch as they are, so every push updates the site. The empty `.nojekyll` file tells Pages to skip its own build step.

## Tools

- **JSON formatter**: format, minify and sort keys; fold any object or array; search by key or value; and see element counts, value types, nesting and size.
- **Stringify**: turn JSON or text into an escaped string, and back again.
- **String comparison**: line and character differences, including hidden characters.
- **Base64**: encode and decode text, with URL-safe output.

## How your data stays private

- There is no third-party code. Everything that runs is in this folder.
- The security policy at the top of `index.html` makes the browser refuse network requests and any script from outside this folder.
- Pasted text is only shown as text, never as HTML, so code inside it cannot run.
- Nothing you paste is saved. Closing the tab clears it. Only the light or dark theme choice is stored.

Browser extensions can read any page you allow them on, including this one. For very sensitive data, turn off their access to file URLs or use a profile without extensions.

## Known limits

- The browser changes Windows line endings to normal ones when you paste, so the comparison cannot show that difference.
- JSON nested more than 1,000 levels deep is refused.

## Adding a tool

1. Create `js/tools/my-tool.js`:

   ```js
   FormatLab.register({
     id: 'my-tool',
     name: 'My tool',
     glyph: 'abc',
     description: 'What it does.',
     mount(el) {
       const { ui } = FormatLab;
       const output = ui.h('pre', { class: 'code' });
       const source = ui.input('Input', 'Paste here', () => {
         output.textContent = source.area.value.toUpperCase();
       });
       el.append(ui.h('div', { class: 'panes' }, source.el, ui.pane('Output', output)));
     },
   });
   ```

2. Add `<script src="js/tools/my-tool.js"></script>` to `index.html`, before `js/app.js`.

## Tests

With Node.js installed, run `node --test tests/core.test.js`.
# the-format-lab
