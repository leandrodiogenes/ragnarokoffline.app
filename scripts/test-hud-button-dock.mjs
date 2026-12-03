import fs from 'node:fs';
import assert from 'node:assert/strict';

class GUIComponent { constructor(name) { this.name = name; } }
const UIManager = { addComponent: component => component };
let stored;
const Preferences = {
	get(_key, defaults) {
		const prefs = { ...defaults, ...structuredClone(stored || {}) };
		prefs.save = () => {
			stored = structuredClone(Object.fromEntries(Object.entries(prefs).filter(([key]) => key !== 'save')));
		};
		return prefs;
	}
};
globalThis.__dockMocks = { GUIComponent, UIManager, Preferences };
const source = 'const { GUIComponent, UIManager, Preferences } = globalThis.__dockMocks;\n' +
	fs.readFileSync(new URL('../patches/HudButtonDock.js', import.meta.url), 'utf8').replace(/^import .+;\r?\n/gm, '');
let sequence = 0;
async function load() {
	return (await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64') + '#' + ++sequence)).default;
}
function icons(dock) {
	const list = Array.from({ length: 9 }, (_, index) => ({ name: 'Icon' + index, _host: { style: {} } }));
	list.forEach((icon, index) => dock.register({ icon, rank: index }));
	return list;
}

stored = { corner: 'bottom-right', anchorX: 38, anchorY: 42, columns: 3,
	rows: 3, flow: 'columns', order: ['Icon2', 'Icon1'] };
let dock = await load();
let list = icons(dock);
assert.equal(list[2]._host.style.right, '142px');
assert.equal(list[2]._host.style.bottom, '146px');
assert.deepEqual(dock.ordered().slice(0, 2).map(entry => entry.id), ['Icon2', 'Icon1']);

dock.update({ corner: 'top-left' });
dock.update({ anchorX: 72, anchorY: 31, columns: 4, order: ['Icon5', 'Icon4'] });
assert.equal(list[5]._host.style.left, '72px');
dock.update({ corner: 'bottom-right' });
assert.equal(list[2]._host.style.right, '142px');
assert.equal(list[2]._host.style.bottom, '146px');
assert.deepEqual(dock.ordered().slice(0, 2).map(entry => entry.id), ['Icon2', 'Icon1']);

dock = await load();
list = icons(dock);
dock.update({ corner: 'top-left' });
assert.equal(list[5]._host.style.left, '72px');
assert.deepEqual(dock.ordered().slice(0, 2).map(entry => entry.id), ['Icon5', 'Icon4']);

stored = { right: 455, top: 17, columns: 6, rows: 2, flow: 'rows', order: ['Icon8'] };
dock = await load();
list = icons(dock);
assert.equal(list[8]._host.style.right, '455px');
assert.equal(list[8]._host.style.top, '17px');
assert.equal(stored.profiles['top-right'].anchorX, 195);

console.log('HUD profiles, persistence and migration passed');
