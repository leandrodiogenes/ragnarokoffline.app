// Página de teste do Grupo: a barra e a janela de verdade, com um servidor de mentira (stubs/jogo.js). Uso: node scripts/grupo-harness/build.mjs
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(H, '../..'), F = p => path.join(H, '../ferreiro-harness/stubs', p), P = p => path.join(APP, 'patches', p), J = path.join(H, 'stubs/jogo.js'), M = n => path.join(H, `stubs/m/${n}.js`);
const { build } = await import(pathToFileURL(path.join(APP, 'vendor/roBrowserLegacy/node_modules/vite/dist/node/index.js')).href);
const C = 'UI/Components/', m = { 'UI/GUIComponent.js': F('GUIComponent.js'), 'UI/UIManager.js': F('UIManager.js'), 'Core/Preferences.js': F('Preferences.js'), 'UI/WindowPlace.js': path.join(H, 'stubs/place.js'), 'UI/UIScale.js': F('vazio.js'), 'Core/Client.js': F('vazio.js'), 'Engine/SessionStorage.js': F('vazio.js'), 'UI/ClampToViewport.js': F('m_Place.js'),
	'DB/DBManager.js': path.join(H, 'stubs/db.js'), 'DB/Monsters/MonsterTable.js': path.join(H, 'stubs/classes.js'), 'DB/Skills/SkillInfo.js': path.join(H, 'stubs/vazio.js'), 'Plugins/Ragnarok/HotkeyHub.mjs': path.join(H, 'stubs/teclas.js'), 'Plugins/Ragnarok/HotkeyControl.mjs': path.join(H, 'stubs/teclas.js'), 'UI/GUI/MouseMode.js': F('m_MouseMode.js'),
	[`${C}PopupMenu/PopupMenu.js`]: path.join(H, 'stubs/menu.js'), [`${C}NotifyCenter/NotifyCenter.js`]: path.join(H, 'stubs/notify.js'), [`${C}GuiaClasse/GuiaFichas.js`]: J, [`${C}LegadoWindow/CharSprite.js`]: J,
	// épico 95: tooltips de verdade (a ficha do mapa é o MapTooltip.embed); o mundo é o da prévia aprovada
	...Object.fromEntries(['HoverCard', 'HoverPlace', 'MobTooltip', 'MapTooltip', 'TooltipPrefs'].map(n => [`${C}Tooltips/${n}.js`, P(`${n}.js`)])), [`${C}Tooltips/WorldData.js`]: M('WorldData'), [`${C}ItemSlot/ItemSlot.js`]: M('ItemSlot'), [`${C}ItemTooltip/ItemTooltip.js`]: M('ItemTooltip'), [`${C}ItemMeta/ItemMeta.js`]: P('ItemMeta.js'), [`${C}ItemBadges/ItemBadges.js`]: M('ItemBadges'), [`${C}AffixRarity/AffixRarity.js`]: M('AffixRarity'),
	// #1848: a grade dos itens da missão é a de verdade, com a tabela de itens do servidor
	...Object.fromEntries(['ItemGradeAbas', 'ItemGrid', 'ItemTile', 'ItemCategory', 'MarketPrices'].map(n => [`${C}${n}/${n}.js`, P(`${n}.js`)])), [`${C}ItemMenu/ItemMenu.js`]: M('ItemMenu'),
	[`${C}DropChance/DropChance.js`]: M('mundo'), [`${C}BestiarioWindow/MobSprite.js`]: M('mundo'), 'Renderer/Entity/MobRank.js': M('mundo'), [`${C}CacadasWindow/CacadasShared.js`]: M('mundo'), 'Renderer/EntityManager.js': M('EntityManager'), 'Renderer/MapRenderer.js': M('MapRenderer'), 'Controls/MouseEventHandler.js': M('Mouse'),
	[`${C}MapaMonstros/AreasNoChao.js`]: M('Areas'), [`${C}NpcEditor/NpcPose.js`]: M('NpcPose'), 'Plugins/Ragnarok/ClientData.mjs': M('ClientData'),
	[`${C}CozinhaWindow/CozinhaMesa.js`]: path.join(H, 'stubs/comida.js'), './GrupoMesa.js': path.join(H, 'stubs/comida.js'), 'UI/WidgetSize.js': path.join(H, 'stubs/tamanho.js'), [`${C}CharRetrato/CharRetrato.js`]: path.join(H, 'stubs/tamanho.js'),
	[`${C}GrupoWidget/GrupoWidget.js`]: P('GrupoWidget.js'), [`${C}GrupoWidget/GrupoWidgetCard.js`]: P('GrupoWidgetCard.js'), [`${C}GrupoWidget/MissaoParadas.js`]: P('MissaoParadas.js'), [`${C}GrupoLounge/GrupoLounge.js`]: P('GrupoLounge.js') };
await build({ configFile: false, logLevel: 'warn', root: H,
	resolve: { alias: [...Object.entries(m).map(([find, replacement]) => ({ find, replacement })), { find: /^UI\/Components\/UiTheme\//, replacement: P('theme').replace(/\\/g, '/') + '/' }, { find: 'PATCHES', replacement: P('') }] },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: true, minify: false, lib: { entry: path.join(H, 'entry.js'), formats: ['iife'], name: 'GH', fileName: () => 'harness.js' } } });
console.log('built');
