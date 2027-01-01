// Página de teste do Banco de itens: a janela de verdade com as respostas de verdade do servidor de teste (loja-relatorio.sh) e, para gravar, um servidor de mentira (stubs/jogo.js).
// Uso: node scripts/banco-harness/build.mjs <pasta do loja-relatorio.sh>; depois sirva a pasta e abra index.html
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(H, '../..'), S = p => path.join(H, 'stubs', p), F = p => path.join(H, '../ferreiro-harness/stubs', p), T = path.join(APP, 'patches/theme').replace(/\\/g, '/') + '/';
const { build } = await import(pathToFileURL(path.join(APP, 'vendor/roBrowserLegacy/node_modules/vite/dist/node/index.js')).href), W = process.argv[2];
const icones = JSON.parse(fs.readFileSync(path.join(APP, '../docs/banco-itens/dados.js'), 'utf8').replace(/^[^=]*=/, '').trim().replace(/;$/, '')).I;
const meta = JSON.parse(fs.readFileSync(path.join(APP, 'patches/ItemMeta.json'), 'utf8'));
fs.mkdirSync(path.join(H, 'dist'), { recursive: true });
const linhas = f => fs.readFileSync(path.join(W, f), 'utf8').split('\n').filter(Boolean).map(l => l.split('\t'));
fs.writeFileSync(path.join(H, 'dist/dados.js'), `window.DADOS=${JSON.stringify({ itens: linhas('banco_a.tsv').map(([id, , n, t, e, lv, f, d]) => [+id, n, +t, +e, +lv, f, d]), resp: Object.fromEntries(linhas('respostas.tsv')), ic: Object.fromEntries(icones.map(r => [r[0], r[4]])), fx: meta.fx || {} })};`);
fs.copyFileSync(path.join(APP, '../docs/banco-itens/icones.webp'), path.join(H, 'dist/icones.webp'));
const C = 'UI/Components/', J = S('jogo.js'), P = p => path.join(APP, 'patches', p), um = n => `\0${n}`;
const nomes = { [`${C}ItemMeta/ItemMeta.js`]: 'ItemMeta', [`${C}ItemSlot/ItemSlot.js`]: 'ItemSlot', [`${C}ItemVisual/ItemVisual.js`]: 'ItemVisual', [`${C}ItemMenu/ItemMenu.js`]: 'ItemMenu', [`${C}ItemTooltip/ItemTooltip.js`]: 'ItemTooltip', [`${C}MarketPrices/MarketPrices.js`]: 'MarketPrices',
	[`${C}Tooltips/MobTooltip.js`]: 'MobTooltip', [`${C}ArmarioWindow/Armario.js`]: 'Armario', [`${C}ItemEditor/ItemEditLive.js`]: 'ItemEditLive', [`${C}NotifyCenter/NotifyCenter.js`]: 'NotifyCenter', 'DB/DBManager.js': 'DB', 'Engine/SessionStorage.js': 'Session', 'Plugins/Ragnarok/HotkeyHub.mjs': 'Hotkeys', 'Plugins/Ragnarok/HotkeyControl.mjs': 'Hotkeys' };
const real = { 'UI/GUIComponent.js': F('GUIComponent.js'), 'UI/UIManager.js': F('UIManager.js'), 'Core/Preferences.js': F('Preferences.js'), 'UI/WindowPlace.js': F('m_Place.js'), 'UI/ClampToViewport.js': F('m_Place.js'), 'UI/UIScale.js': F('vazio.js'), 'Core/Client.js': F('vazio.js'), 'UI/GUI/MouseMode.js': F('m_MouseMode.js'),
	[`${C}PopupMenu/PopupMenu.js`]: P('PopupMenu.js'), [`${C}CaixasWindow/CaixasApi.js`]: P('CaixasApi.js'), [`${C}DungeonWindow/DungeonNossas.js`]: P('dungeons/DungeonNossas.js'), [`${C}BancoWindow/Banco.js`]: P('banco/Banco.js') };
await build({ configFile: false, logLevel: 'warn', root: H,
	plugins: [{ name: 'jogo', enforce: 'pre', resolveId: id => (nomes[id] ? um(nomes[id]) : id === 'PATCHES/theme/UiKit.css?raw' ? `${T}UiKit.css?raw` : null), load: id => (id[0] === '\0' && Object.values(nomes).includes(id.slice(1)) ? `export * from ${JSON.stringify(J)}; export { ${id.slice(1)} as default } from ${JSON.stringify(J)};` : null) }],
	resolve: { alias: [...Object.entries(real).map(([find, replacement]) => ({ find, replacement })), { find: /^UI\/Components\/UiTheme\//, replacement: T }, { find: 'PATCHES', replacement: path.join(APP, 'patches') }, { find: 'DOCS', replacement: path.join(APP, '../docs') }] },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: false, minify: false, lib: { entry: path.join(H, 'entry.js'), formats: ['iife'], name: 'BH', fileName: () => 'harness.js' } } });
console.log('built');
