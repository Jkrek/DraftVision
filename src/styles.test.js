/* Every page's stylesheet stays loaded once visited, so two components that
   style the same bare class break each other. `.field` did: the home page's
   football field stretched each row of the sign-up form to 520px. */
import fs from 'fs';
import path from 'path';

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : path.join(dir, e.name)));

// the button base, loaded on every page by design
const SHARED = ['btn', 'btn-primary'];

test('no two stylesheets own the same class', () => {
  const owners = {};
  walk(__dirname).filter((f) => f.endsWith('.css')).forEach((file) => {
    const css = fs.readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    (css.match(/[^{}]+(?=\{)/g) || []).flatMap((s) => s.split(',')).forEach((sel) => {
      // `.name`, `.name:hover`, `.name > label`: the rules that would leak
      const m = sel.trim().match(/^\.([a-zA-Z][\w-]*)(?::[\w-]+)?(?:\s*>\s*[a-z]+)?$/);
      if (m) (owners[m[1]] = owners[m[1]] || new Set()).add(path.basename(file));
    });
  });
  const shared = Object.entries(owners).filter(([name, files]) => files.size > 1 && !SHARED.includes(name))
    .map(([name, files]) => `${name}: ${[...files].join(', ')}`);
  expect(shared).toEqual([]);
});
