// Página de teste do Grupo: a barra e a janela de verdade, com um servidor de mentira (stubs/jogo.js). Uso: node scripts/grupo-harness/build.mjs
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
const H = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(H, '../..'), F = p => path.join(H, '../ferreiro-harness/stubs', p), P = p => path.join(APP, 'patches', p), J = path.join(H, 'stubs/jogo.js');
const { build } = await import(pathToFileURL(path.join(APP, 'vendor/roBrowserLegacy/node_modules/vite/dist/node/index.js')).href);
const C = 'UI/Components/', m = { 'UI/GUIComponent.js': F('GUIComponent.js'), 'UI/UIManager.js': F('UIManager.js'), 'Core/Preferences.js': F('Preferences.js'), 'UI/WindowPlace.js': path.join(H, 'stubs/place.js'), 'UI/UIScale.js': F('vazio.js'), 'Core/Client.js': F('vazio.js'), 'Engine/SessionStorage.js': F('vazio.js'), 'UI/ClampToViewport.js': F('m_Place.js'),
	'DB/DBManager.js': path.join(H, 'stubs/db.js'), 'DB/Monsters/MonsterTable.js': path.join(H, 'stubs/classes.js'), 'DB/Skills/SkillInfo.js': path.join(H, 'stubs/vazio.js'), 'Plugins/Ragnarok/HotkeyHub.mjs': path.join(H, 'stubs/teclas.js'), 'Plugins/Ragnarok/HotkeyControl.mjs': path.join(H, 'stubs/teclas.js'),
	[`${C}PopupMenu/PopupMenu.js`]: path.join(H, 'stubs/menu.js'), [`${C}NotifyCenter/NotifyCenter.js`]: path.join(H, 'stubs/notify.js'), [`${C}ItemSlot/ItemSlot.js`]: path.join(H, 'stubs/vazio.js'), [`${C}GuiaClasse/GuiaFichas.js`]: J, [`${C}LegadoWindow/CharSprite.js`]: J,
	[`${C}GrupoWidget/GrupoWidget.js`]: P('GrupoWidget.js') };
await build({ configFile: false, logLevel: 'warn', root: H,
	resolve: { alias: [...Object.entries(m).map(([find, replacement]) => ({ find, replacement })), { find: /^UI\/Components\/UiTheme\//, replacement: P('theme').replace(/\\/g, '/') + '/' }, { find: 'PATCHES', replacement: P('') }] },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: true, minify: false, lib: { entry: path.join(H, 'entry.js'), formats: ['iife'], name: 'GH', fileName: () => 'harness.js' } } });
console.log('built');
