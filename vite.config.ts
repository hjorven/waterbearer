import { defineConfig, type Plugin } from 'vite';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { createHash } from 'node:crypto';
import ts from 'typescript';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

function publicFiles(dir: string, base = dir): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...publicFiles(p, base));
    else out.push('/' + relative(base, p).split('\\').join('/'));
  }
  return out;
}

/** Builds src/pwa/sw.ts as /sw.js (no hash) with the version and the list of all built files (8.7). */
function serviceWorker(): Plugin {
  return {
    name: 'waterbearer-sw',
    apply: 'build',
    generateBundle(_opts, bundle) {
      const skip = new Set(['/_headers', '/404.html', '/sw.js', '/og.png']);
      const files = ['/', ...Object.keys(bundle).map((f) => '/' + f).filter((f) => !f.endsWith('.map') && f !== '/index.html'), ...publicFiles('public')]
        .filter((f) => !skip.has(f));
      const unique = [...new Set(files)].sort();
      const version = `${pkg.version}-${createHash('sha256').update(unique.join('\n')).digest('hex').slice(0, 10)}`;
      const src = readFileSync('src/pwa/sw.ts', 'utf8');
      const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None, removeComments: false } }).outputText
        .replace('__SW_VERSION__', version)
        .replace('__SW_FILES__', JSON.stringify(unique).replace(/\\/g, '\\\\').replace(/'/g, "\\'"));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: js.replace(/^export \{\};?\s*$/m, '') });
    },
  };
}

export default defineConfig({
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  build: {
    target: ['es2022', 'safari15.4', 'chrome108', 'firefox101', 'edge108'],
    modulePreload: { polyfill: false },
    cssCodeSplit: false,
    assetsInlineLimit: 0,
    rollupOptions: { input: 'index.html' },
  },
  worker: { format: 'es' },
  server: { port: 5180 },
  preview: { port: 4173 },
  plugins: [serviceWorker()],
});
