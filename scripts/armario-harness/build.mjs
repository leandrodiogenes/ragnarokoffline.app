// Página de teste do Armário de visuais (#1721): a janela e o Armario.js de verdade, com o jogo e o servidor de mentira (stubs/jogo.js). Uso: node scripts/armario-harness/build.mjs
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(H, '../..'), S = p => path.join(H, 'stubs', p), F = p => path.join(APP, 'scripts/ferreiro-harness/stubs', p), T = path.join(APP, 'patches/theme').replace(/\\/g, '/') + '/';
const { build } = await import(pathToFileURL(path.join(APP, 'vendor/roBrowserLegacy/node_modules/vite/dist/node/index.js')).href);
const RB = path.join(APP, 'vendor/roBrowserLegacy/src');
const C = 'UI/Components/', J = name => `\0jogo:${name}`;
// cada módulo do jogo é o export default de um nome do jogo.js
const fake = { 'Engine/SessionStorage.js': 'Session', 'DB/Monsters/MonsterTable.js': 'MonsterTable', 'Renderer/Entity/Camadas.js': 'Camadas', 'Plugins/Ragnarok/HotkeyControl.mjs': 'Hotkeys', 'Plugins/Ragnarok/HotkeyHub.mjs': 'Hotkeys', [`${C}LegadoWindow/CharSprite.js`]: 'Hotkeys',
	[`${C}ItemMeta/ItemMeta.js`]: 'ItemMeta', [`${C}ItemSlot/ItemSlot.js`]: 'ItemSlot', [`${C}ItemVisual/ItemVisual.js`]: 'ItemVisual', [`${C}ItemBadges/ItemBadges.js`]: 'ItemBadges', [`${C}ItemMenu/ItemMenu.js`]: 'ItemMenu', [`${C}ItemTooltip/ItemTooltip.js`]: 'ItemTooltip', [`${C}BancoWindow/Banco.js`]: 'Banco', [`${C}NotifyCenter/NotifyCenter.js`]: 'Notify' };
const jogo = { name: 'jogo', enforce: 'pre', resolveId: id => (fake[id] ? J(fake[id]) : null), load: id => (id.startsWith('\0jogo:') ? `export * from ${JSON.stringify(S('jogo.js'))}; export { ${id.slice(6)} as default } from ${JSON.stringify(S('jogo.js'))};` : null) };
const m = { 'UI/GUIComponent.js': F('GUIComponent.js'), 'UI/UIManager.js': F('UIManager.js'), 'Core/Preferences.js': F('Preferences.js'), 'UI/WindowPlace.js': F('m_Place.js'), 'UI/ClampToViewport.js': F('m_Place.js'), 'UI/UIScale.js': F('vazio.js'), 'Core/Client.js': S('Client.js'), 'DB/Effects/HatEffectLoader.js': S('HatEffectLoader.js'),
	'UI/Components/ItemVisual/EfeitoTela.js': path.join(APP, 'patches/EfeitoTela.js'), 'Vendors/libgif.js': F('vazio.js'), 'Utils/CodepageManager.js': S('Codepage.js') };
await build({ configFile: false, logLevel: 'warn', root: H, plugins: [jogo],
	resolve: { alias: [...Object.entries(m).map(([find, replacement]) => ({ find, replacement })), { find: /^UI\/Components\/UiTheme\//, replacement: T }, { find: /^(Loaders|Utils)\//, replacement: `${RB.replace(/\\/g, '/')}/$1/` }, { find: 'PATCHES', replacement: path.join(APP, 'patches') }] },
	build: { outDir: path.join(H, 'dist'), minify: false, lib: { entry: path.join(H, 'entry.js'), formats: ['iife'], name: 'AH', fileName: () => 'harness.js' } } });
console.log('built');
