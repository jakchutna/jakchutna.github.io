import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const root = import.meta.dirname;
const pages = ['index', '404', 'archiv/index', 'statistiky/index', 'prihlaseni/index', 'registrace/index', 'zapomenute-heslo/index', 'nove-heslo/index', 'ucet/index', 'hodnoceni/index', 'jidlo/index', 'soukromi/index', 'sprava/index'];

/** Vloží společnou hlavičku, patičku a metadata přímo do statického HTML. */
function partials(): Plugin {
  return {
    name: 'jakchutna-partials',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        const path = ctx.path.replace(/index\.html$/, '');
        return html
          .replace(/<!-- @(\w+) -->/g, (_, name: string) => {
            const file = resolve(root, `src/partials/${name}.html`);
            if (!existsSync(file)) throw new Error(`Chybí šablona ${file}`);
            return readFileSync(file, 'utf8');
          })
          .replaceAll(`data-nav href="${path}"`, `data-nav aria-current="page" href="${path}"`);
      },
    },
  };
}

export default defineConfig({
  appType: 'mpa',
  plugins: [partials()],
  build: {
    rollupOptions: { input: pages.map((page) => resolve(root, `${page}.html`)) },
  },
});
