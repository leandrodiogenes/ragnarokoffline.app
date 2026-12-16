import { build } from 'file:///J:/Games/Ragnarok%20Offline/ro-source/ragnarokoffline.app/vendor/roBrowserLegacy/node_modules/vite/dist/node/index.js';
import path from 'path';
const H = process.argv[2], APP = process.argv[3];
const S = p => path.join(H, 'stubs', p);
const RB = path.join(APP, 'vendor/roBrowserLegacy/src');
await build({
	configFile: false, logLevel: 'warn', root: H,
	resolve: { alias: [
		{ find: 'PATCHES', replacement: path.join(APP, 'patches') },
		{ find: 'DB/DBManager.js', replacement: S('DB.js') },
		{ find: 'Renderer/Renderer.js', replacement: S('Renderer.js') },
		{ find: 'Core/Client.js', replacement: S('Client.js') },
		{ find: 'Core/Events.js', replacement: S('Events.js') },
		{ find: 'Core/Preferences.js', replacement: S('Preferences.js') },
		{ find: 'Core/Configs.js', replacement: S('Configs.js') },
		{ find: 'Controls/KeyEventHandler.js', replacement: S('KEYS.js') },
		{ find: 'Controls/MouseEventHandler.js', replacement: S('Mouse.js') },
		{ find: 'Controls/BattleMode.js', replacement: S('BattleMode.js') },
		{ find: 'Controls/ProcessCommand.js', replacement: S('Commands.js') },
		{ find: 'UI/CursorManager.js', replacement: S('Cursor.js') },
		{ find: 'UI/UIManager.js', replacement: S('UIManager.js') },
		{ find: 'UI/GUIComponent.js', replacement: S('GUIComponent.js') },
		{ find: 'UI/Elements/Elements.js', replacement: S('Elements.js') },
		{ find: 'Engine/SessionStorage.js', replacement: S('Session.js') },
		{ find: 'Renderer/EntityManager.js', replacement: S('EntityManager.js') },
		{ find: 'UI/WheelSteps.js', replacement: path.join(RB, 'UI/WheelSteps.js') },
		{ find: 'UI/Components/UiTheme/UiTheme.js', replacement: path.join(APP, 'patches/theme/UiTheme.js') },
		{ find: 'UI/TouchScroll.js', replacement: path.join(APP, 'patches/touch/TouchScroll.js') },
		{ find: /^UI\/Components\/(ChatBox|ChatBoxSettings)\//, replacement: path.join(H, 'src/$1/') }
	] },
	build: { outDir: path.join(H, 'dist'), emptyOutDir: true, minify: false,
		lib: { entry: path.join(H, 'entry.js'), formats: ['iife'], name: 'H', fileName: () => 'harness.js' },
		rollupOptions: { external: [/^Engine\/MapEngine\//] } }
});
console.log('built');
