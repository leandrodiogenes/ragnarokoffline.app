// Página de teste da HUD (#1766, #1767, #1772): o HudButtonDock, os radiais, a lista Disponíveis e o Menu Esc DE VERDADE, com módulos e janelas de mentira do entry.js.
// Uso, na pasta do app: node scripts/hud-harness/build.mjs   e abrir pelo servidor docs-preview:
//   http://127.0.0.1:8987/ragnarokoffline.app/scripts/hud-harness/index.html        (guarda no localStorage da origem só as chaves HudButtonDock e MenuEsc)
//   no console: localStorage.removeItem('HudButtonDock'), recarregar, await T.testa()   → [] = tudo certo
// Usa o client com os patches: vendor/roBrowserLegacy (o build.sh deixa assim) ou a pasta de RAGNAROK_ROBROWSER_DIR (cópia isolada).
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), VENDOR = path.resolve(H, '../../vendor/roBrowserLegacy'), RB = path.resolve(process.env.RAGNAROK_ROBROWSER_DIR || VENDOR);
const { build } = await import(pathToFileURL(path.join(VENDOR, 'node_modules/vite/dist/node/index.js')).href);
const { dirs } = JSON.parse(fs.readFileSync(path.join(VENDOR, 'aliases.json'), 'utf8'));
// a cópia isolada não tem node_modules: os pacotes saem do vendor
const pacotes = { name: 'pacotes', resolveId(id) { return /^[a-z@][\w@/.-]*$/i.test(id) && !dirs.some(d => id.startsWith(`${d}/`)) ? this.resolve(id, path.join(VENDOR, 'src/main.js'), { skipSelf: true }) : null; } };
await build({ configFile: false, logLevel: 'error', root: H, base: './', worker: { format: 'es' }, plugins: [pacotes],
	resolve: { alias: dirs.map(d => ({ find: d, replacement: path.join(RB, 'src', d) })) },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: true, minify: false, target: 'esnext', lib: { entry: path.join(H, 'entry.js'), formats: ['es'], fileName: () => 'harness.js' }, rollupOptions: { output: { inlineDynamicImports: true } } } });
console.log('built');
