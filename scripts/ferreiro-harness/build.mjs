// Páginas de teste do Ferreiro (index.html) e do Tecelão (tecelao.html): as janelas e os admins de verdade, com o jogo e o servidor de mentira (stubs/jogo.js). Uso: node scripts/ferreiro-harness/build.mjs
import path from 'path';
import fs from 'fs';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(H, '../..'), S = p => path.join(H, 'stubs', p), T = p => path.join(APP, 'patches/theme', p);
const { build } = await import(pathToFileURL(path.join(APP, 'vendor/roBrowserLegacy/node_modules/vite/dist/node/index.js')).href);
const hpp = fs.readFileSync(path.join(APP, 'third-party/midgard/files/src/map/midgard/ferreiro_dados.hpp'), 'utf8');
const ling = [...hpp.matchAll(/^\t\{ (\d+), (\d), (\d+), \{ (.*) \} \},?$/gm)].map(m => [+m[1], +m[2], +m[3], [...m[4].matchAll(/\{ (\d+), (\d+) \}/g)].map(x => [+x[1], +x[2]])]);
fs.writeFileSync(S('lingotes.json'), JSON.stringify(ling));
const nomes = Object.fromEntries(['ferreiro', 'tecelao', 'cozinha'].flatMap(d => JSON.parse(fs.readFileSync(path.join(APP, `patches/${d}/itens.json`), 'utf8')).map(x => [x.id, x.nome])));
Object.assign(nomes, { 7054: 'Brigan', 999: 'Steel', 7321: 'Crystal Fragment', 984: 'Oridecon', 7097: 'Burning Heart', 25730: 'Zelunium Ore', 998: 'Iron', 25728: 'Shadowdecon Ore', 923: 'Evil Horn', 1001074: 'Heavy Chain', 943: 'Solid Shell', 7564: 'Rotten Meat', 1001079: 'Monstrous Tentacles', 1037: 'Dragon Tail', 1001078: 'Fragments of the Blue Moon', 7221: 'Tangled Chains', 59922: 'Relicário', 55002: 'Baú T3', 55003: 'Baú T4', 55004: 'Baú T5' });
fs.writeFileSync(S('nomes.json'), JSON.stringify(nomes));
const thpp = fs.readFileSync(path.join(APP, 'third-party/midgard/files/src/map/midgard/tecelao_dados.hpp'), 'utf8'), par = s => [...s.matchAll(/\{ (\d+), (\d+) \}/g)].map(x => [+x[1], +x[2]]);
fs.writeFileSync(S('tecelao.json'), JSON.stringify({
	f: [...thpp.matchAll(/^\t\{ (\d+), (\d), \{ (.*) \} \},?$/gm)].map(m => [+m[1], +m[2], [...m[3].matchAll(/\{ (\d+), "(\w+)" \}/g)].map(x => [+x[1], x[2]])]),
	t: thpp.match(/TECIDOS\[\] = \{ ([\d, ]+) \}/)[1].split(', ').map(Number), i: par(thpp.slice(thpp.indexOf('SEED_VISUAIS'))) }));
const C = 'UI/Components/', m = { 'UI/GUIComponent.js': S('GUIComponent.js'), 'UI/UIManager.js': S('UIManager.js'), 'Core/Preferences.js': S('Preferences.js'), 'Engine/SessionStorage.js': S('m_Session.js'), 'DB/DBManager.js': S('m_DB.js'), 'UI/WindowPlace.js': S('m_Place.js'), 'UI/ClampToViewport.js': S('m_Place.js'), 'UI/UIScale.js': S('vazio.js'), 'Core/Client.js': S('vazio.js'),
	[`${C}ArmarioWindow/Armario.js`]: S('m_Armario.js'), [`${C}BancoWindow/Banco.js`]: S('m_Banco.js'), [`${C}ItemMeta/ItemMeta.js`]: S('m_ItemMeta.js'), [`${C}ItemSlot/ItemSlot.js`]: S('m_ItemSlot.js'), [`${C}ItemVisual/ItemVisual.js`]: S('m_ItemVisual.js'), [`${C}NotifyCenter/NotifyCenter.js`]: S('m_Notify.js'),
	[`${C}Tooltips/WorldData.js`]: S('m_WorldData.js'), [`${C}Tooltips/MobTooltip.js`]: S('m_Mob.js'), [`${C}ItemTooltip/ItemTooltip.js`]: S('m_Tip.js'), [`${C}CozinhaWindow/CozinhaMesa.js`]: S('m_Mesa.js'), 'Plugins/Ragnarok/HotkeyControl.mjs': S('m_Hotkeys.js'), 'Plugins/Ragnarok/HotkeyHub.mjs': S('m_Hotkeys.js'),
	[`${C}CraftKit/CraftKit.js`]: path.join(APP, 'patches/CraftKit.js'), [`${C}CraftKit/OficioKit.js`]: path.join(APP, 'patches/OficioKit.js'), [`${C}CraftKit/OficioTela.js`]: path.join(APP, 'patches/OficioTela.js'), [`${C}CraftKit/OficioTela.css?raw`]: path.join(APP, 'patches/OficioTela.css') + '?raw', [`${C}CacadasWindow/CacadasShared.js`]: S('m_Mob.js') };
for (const [file, out] of [['entry.js', 'harness.js'], ['tecelao.js', 'tecelao.js']]) await build({ configFile: false, logLevel: 'warn', root: H,
	resolve: { alias: [...Object.entries(m).map(([find, replacement]) => ({ find, replacement })), { find: /^UI\/Components\/UiTheme\//, replacement: T('').replace(/\\/g, '/') + '/' }, { find: 'PATCHES', replacement: path.join(APP, 'patches') }, { find: 'DOCS', replacement: path.join(APP, '../docs') }] },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: file === 'entry.js', minify: false, lib: { entry: path.join(H, file), formats: ['iife'], name: 'FH', fileName: () => out } } });
console.log('built');
