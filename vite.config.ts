import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, loadEnv, type Plugin } from 'vite';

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

/** Stránky smí spouštět jen vlastní skripty a mluvit jen s naší databází. Ve vývoji by to blokovalo Vite. */
function contentSecurityPolicy(supabaseUrl: string | undefined): Plugin {
  const connect = supabaseUrl ? ` ${new URL(supabaseUrl).origin}` : '';
  const policy = [
    "default-src 'self'", "script-src 'self'", "style-src 'self'", "style-src-attr 'unsafe-inline'", "img-src 'self' data:",
    `connect-src 'self'${connect}`, "object-src 'none'", "base-uri 'none'", "form-action 'self'",
  ].join('; ');
  return {
    name: 'jakchutna-csp',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }],
  };
}

export default defineConfig(({ mode }) => ({
  appType: 'mpa',
  plugins: [partials(), contentSecurityPolicy(loadEnv(mode, root).VITE_SUPABASE_URL)],
  build: {
    rollupOptions: { input: pages.map((page) => resolve(root, `${page}.html`)) },
  },
}));
