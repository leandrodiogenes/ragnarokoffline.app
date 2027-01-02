// Página de teste da janela Proteções (#1885): a janela, o ItemGuard e as cores de afixo de verdade, com um servidor de mentira que segue o item_guard.cpp
// e a amostra de docs/protecoes/dados.json. Uso: node scripts/protecoes-harness/build.mjs; abrir pelo servidor docs-preview (porta 8987):
// /ragnarokoffline.app/scripts/protecoes-harness/index.html. No console: await TESTE().
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(H, '../..'), F = p => path.join(H, '../ferreiro-harness/stubs', p), P = p => path.join(APP, 'patches', p), J = path.join(H, 'stubs/jogo.js'), R = path.join(H, 'stubs/resto.js');
const { build } = await import(pathToFileURL(path.join(APP, 'vendor/roBrowserLegacy/node_modules/vite/dist/node/index.js')).href);
const C = 'UI/Components/';
const m = { 'UI/GUIComponent.js': F('GUIComponent.js'), 'UI/UIManager.js': F('UIManager.js'), 'Core/Preferences.js': F('Preferences.js'), 'UI/WindowPlace.js': F('m_Place.js'), 'UI/UIScale.js': F('vazio.js'), 'Core/Client.js': F('vazio.js'), 'UI/ClampToViewport.js': F('m_Place.js'), 'UI/GUI/MouseMode.js': F('m_MouseMode.js'),
	'Engine/SessionStorage.js': J, 'DB/Items/ItemRandomOptionTable.js': path.join(H, 'stubs/tabela.js'), [`${C}Inventory/Inventory.js`]: J, [`${C}Equipment/Equipment.js`]: J, [`${C}ItemBadges/ItemBadges.js`]: J, [`${C}ItemGrid/ItemGrid.js`]: J,
	[`${C}AffixRarity/AffixRarity.js`]: P('AffixRarity.js'), [`${C}ItemGuard/ItemGuard.js`]: P('ItemGuard.js'), [`${C}Protecoes/ProtecoesWindow.js`]: P('protecoes/ProtecoesWindow.js'), [`${C}Protecoes/ProtecoesAfixos.js`]: P('protecoes/ProtecoesAfixos.js'),
	// a aba Proteções do Filtro de Loot, que abre a janela
	[`${C}LootFiltro/LootFiltroWindow.js`]: P('LootFiltroWindow.js'), 'DB/DBManager.js': R, 'Renderer/MapRenderer.js': R, 'Plugins/Ragnarok/PluginWindows.mjs': R, [`${C}CacadasWindow/CacadasShared.js`]: R, [`${C}ItemSlot/ItemSlot.js`]: R, [`${C}ItemTooltip/ItemTooltip.js`]: R,
	[`${C}NotifyCenter/NotifyCenter.js`]: R, [`${C}PopupMenu/PopupMenu.js`]: P('PopupMenu.js'), [`${C}Tooltips/WorldData.js`]: R, 'Plugins/Ragnarok/HotkeyHub.mjs': R, 'Plugins/Ragnarok/HotkeyControl.mjs': R };
await build({ configFile: false, logLevel: 'warn', root: H, json: { stringify: true },
	resolve: { alias: [...Object.entries(m).map(([find, replacement]) => ({ find, replacement })), { find: /^UI\/Components\/UiTheme\//, replacement: P('theme').replace(/\\/g, '/') + '/' }, { find: 'PATCHES', replacement: P('') }] },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: true, minify: false, lib: { entry: path.join(H, 'entry.js'), formats: ['iife'], name: 'PH', fileName: () => 'harness.js' } } });
console.log('built');
