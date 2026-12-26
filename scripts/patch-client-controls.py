#!/usr/bin/env python3
"""Versioned client API hooks; fail if a pinned upstream contract changes."""
from pathlib import Path
import shutil
import sys

root, rb = map(Path, sys.argv[1:])
destination = rb / 'src/Plugins/Ragnarok'
destination.mkdir(parents=True, exist_ok=True)
for source in (root / 'patches/client').glob('*.mjs'):
    shutil.copyfile(source, destination / source.name)
shutil.copyfile(root / 'patches/client/PluginManager.js', rb / 'src/Plugins/PluginManager.js')


def edit(file, old, new):
    path = rb / 'src' / file
    text = path.read_text()
    if new in text:
        return
    if text.count(old) != 1:
        sys.exit(f'{file}: expected one extension hook anchor, got {text.count(old)}: {old[:80]!r}')
    path.write_text(text.replace(old, new, 1))


def runtime(file):
    path = rb / 'src' / file
    text = path.read_text()
    line = "import ClientRuntime from 'Plugins/Ragnarok/ExtensionRuntime.mjs';\n"
    if line not in text:
        path.write_text(line + text)


# Older working checkouts have the previous unconditional WASD patch installed.
p = rb / 'src/Engine/MapEngine.js'
s = p.read_text().replace("import KeyboardMove from 'Controls/KeyboardMove.js';\n", '').replace('\t\t\tKeyboardMove.init();\n', '')
p.write_text(s)

edit('App/Online.js', "import Plugins from 'Plugins/PluginManager.js';",
     "import Plugins from 'Plugins/PluginManager.js';\nimport { init as initExtensions } from 'Plugins/Ragnarok/ExtensionBridge.mjs';")
edit('App/Online.js', 'export function init() {', 'export async function init() {')
edit('App/Online.js', '\tPlugins.init();\n\tGameEngine.init();', '\tinitExtensions();\n\tawait Plugins.init();\n\tGameEngine.init();')
edit('App/Online.js', "\twindow.addEventListener('pagehide', persistUI);",
     "\twindow.addEventListener('pagehide', () => { persistUI(); Plugins.dispose(); });\n"
     "\twindow.addEventListener('pageshow', event => { if (event.persisted) location.reload(); });")

runtime('UI/GUIComponent.js')
edit('UI/GUIComponent.js', '\t\t// Scrollbars (skipped for lightweight non-scrolling components like EntityRoom)\n',
     '\t\tClientRuntime.appendComponent(this);\n\n\t\t// Scrollbars (skipped for lightweight non-scrolling components like EntityRoom)\n')
edit('UI/GUIComponent.js', '\tremove() {\n\t\tthis.__active = false;',
     '\tremove() {\n\t\tClientRuntime.removeComponent(this);\n\t\tthis.__active = false;')

runtime('Renderer/MapRenderer.js')
edit('Renderer/MapRenderer.js', '\t\t// Support for instance map',
     "\t\tClientRuntime.leaveMap('loading');\n\n\t\t// Support for instance map")
edit('Engine/MapEngine.js', "import MapControl from 'Controls/MapControl.js';",
     "import MapControl from 'Controls/MapControl.js';\nimport { enterMap as enterExtensionMap } from 'Plugins/Ragnarok/ExtensionBridge.mjs';")
edit('Engine/MapEngine.js', '\t\t// Reload plugins\n', '\t\tenterExtensionMap(MapRenderer.currentMap);\n\n\t\t// Reload plugins\n')
runtime('Engine/MapEngine/Main.js')
edit('Engine/MapEngine/Main.js', 'function onPlayerMove(pkt) {\n',
     'function onPlayerMove(pkt) {\n\tClientRuntime.recordMovement(pkt.MoveData);\n')

# #677: as respostas das janelas (@@reply/@@event, pedaços de 180 bytes) chegam como fala e montavam um balão
# invisível cada uma (quebra de linha letra a letra com measureText): ~1 ms por pedaço, 1,2 s no catálogo do Atlas.
# A linha continua indo ao ChatBox (a ponte da PluginWindows a pega lá); só o balão é pulado, em toda origem de fala.
edit('Renderer/Entity/EntityDialog.js', '\tset(text, fontColor) {\n\t\t// Save info\n',
     "\tset(text, fontColor) {\n"
     "\t\tif (typeof text === 'string' && (text.startsWith('@@reply ') || text.startsWith('@@event '))) return;\n\n"
     "\t\t// Save info\n")

# #708: barra de rolagem clássica (GUIComponent._setupScrollbars) varria a janela inteira a cada mudança de DOM.
# #708 no UI/GUI/Scrollbars.js desde o merge do upstream de 2026-12 (o GUIComponent foi dividido)
edit('UI/GUI/Scrollbars.js', "\t\tconst checkScrollbars = el => {\n\t\t\t// Check the element itself and all descendants\n\t\t\tconst candidates = [el, ...el.querySelectorAll('*')];\n\t\t\tfor (const node of candidates) {\n\t\t\t\tif (node.nodeType !== 1) continue;\n\n\t\t\t\tif (node._roScrollbarApplied) {\n\t\t\t\t\tgetScrollBar()?.applyDOMScrollbar(node);\n\t\t\t\t\tcontinue;\n\t\t\t\t}\n\n\t\t\t\tconst oy = window.getComputedStyle(node).overflowY;\n\t\t\t\tif (oy === 'auto' || oy === 'scroll') {\n\t\t\t\t\tgetScrollBar()?.applyDOMScrollbar(node);\n\t\t\t\t}\n\t\t\t}\n\t\t};\n\n\t\t// Stagger checks to wait for CSS parsing\n\t\tcheckScrollbars(root);\n\t\tsetTimeout(() => checkScrollbars(root), 50);\n\t\tsetTimeout(() => checkScrollbars(root), 150);\n\t\tsetTimeout(() => checkScrollbars(root), 500);\n\n\t\t// Deps may land after the staggered checks\n\t\tif (!getScrollBar()) {\n\t\t\tensureDeps().then(() => {\n\t\t\t\tif (component._host?.parentNode) checkScrollbars(root);\n\t\t\t});\n\t\t}\n\n\t\t// Re-apply on visibility or content changes\n\t\tconst observer = new MutationObserver(mutations => {\n\t\t\tlet needsCheck = false;\n\t\t\tfor (const mutation of mutations) {\n\t\t\t\tif (mutation.type === 'childList') {\n\t\t\t\t\tneedsCheck = true;\n\t\t\t\t} else if (mutation.type === 'attributes') {\n\t\t\t\t\tif (mutation.attributeName === 'style') {\n\t\t\t\t\t\tconst oldVal = mutation.oldValue || '';\n\t\t\t\t\t\tconst wasHidden = oldVal.includes('display: none') || oldVal.includes('display:none');\n\t\t\t\t\t\tconst isHidden = mutation.target.style.display === 'none';\n\t\t\t\t\t\tif (wasHidden && !isHidden) needsCheck = true;\n\t\t\t\t\t} else if (mutation.attributeName === 'class') {\n\t\t\t\t\t\tneedsCheck = true;\n\t\t\t\t\t}\n\t\t\t\t}\n\t\t\t}\n\t\t\tif (needsCheck) checkScrollbars(root);\n\t\t});\n",
     "\t\t// #708: a varredura olhava a janela inteira (getComputedStyle de cada elemento) a cada mudança de DOM, sem espaço\n\t\t// entre uma e outra: chat a cada mensagem, minimapa 60 vezes por segundo. Agora a janela inteira só nas checagens\n\t\t// do começo; depois, só o trecho que mudou, juntado numa passada a cada 100 ms, e as barras já aplicadas são\n\t\t// reiniciadas (o conteúdo pode ter crescido). Não desce em content-visibility (ler estilo lá dentro monta o trecho).\n\t\tconst applied = new Set();\n\t\tconst checkScrollbars = el => {\n\t\t\tconst stack = [el];\n\t\t\twhile (stack.length) {\n\t\t\t\tconst node = stack.pop();\n\t\t\t\tif (node.nodeType !== 1 || node.classList.contains('ro-custom-scrollbar')) continue;\n\t\t\t\tif (node._roScrollbarApplied) {\n\t\t\t\t\tapplied.add(node);\n\t\t\t\t\tgetScrollBar()?.applyDOMScrollbar(node);\n\t\t\t\t} else {\n\t\t\t\t\tconst cs = window.getComputedStyle(node);\n\t\t\t\t\tif (cs.overflowY === 'auto' || cs.overflowY === 'scroll') {\n\t\t\t\t\t\tapplied.add(node);\n\t\t\t\t\t\tgetScrollBar()?.applyDOMScrollbar(node);\n\t\t\t\t\t}\n\t\t\t\t\tif (cs.contentVisibility === 'auto' || cs.contentVisibility === 'hidden') continue;\n\t\t\t\t}\n\t\t\t\tfor (let c = node.lastElementChild; c; c = c.previousElementSibling) stack.push(c);\n\t\t\t}\n\t\t};\n\t\tconst dirty = new Set();\n\t\tlet flushTimer = 0;\n\t\tconst flush = () => {\n\t\t\tflushTimer = 0;\n\t\t\tconst roots = [...dirty];\n\t\t\tdirty.clear();\n\t\t\tif (!root.isConnected) return;\n\t\t\tif (roots.length > 200) checkScrollbars(root);\n\t\t\telse for (const node of roots) if (node.isConnected && root.contains(node)) checkScrollbars(node);\n\t\t\tfor (const node of [...applied]) {\n\t\t\t\tif (!node.isConnected || !root.contains(node)) { applied.delete(node); continue; }\n\t\t\t\tif (!roots.includes(node)) getScrollBar()?.applyDOMScrollbar(node);\n\t\t\t}\n\t\t};\n\t\tconst queue = node => { dirty.add(node); flushTimer ||= setTimeout(flush, 100); };\n\n\t\t// Stagger checks to wait for CSS parsing\n\t\tcheckScrollbars(root);\n\t\tsetTimeout(() => checkScrollbars(root), 50);\n\t\tsetTimeout(() => checkScrollbars(root), 150);\n\t\tsetTimeout(() => checkScrollbars(root), 500);\n\n\t\t// Deps may land after the staggered checks\n\t\tif (!getScrollBar()) {\n\t\t\tensureDeps().then(() => {\n\t\t\t\tif (component._host?.parentNode) checkScrollbars(root);\n\t\t\t});\n\t\t}\n\n\t\t// Re-apply on visibility or content changes\n\t\tconst observer = new MutationObserver(mutations => {\n\t\t\tfor (const mutation of mutations) {\n\t\t\t\tconst target = mutation.target;\n\t\t\t\tif (target.nodeType === 1 && target.closest('.ro-custom-scrollbar')) continue;   // a própria barra\n\t\t\t\tif (mutation.type === 'childList') {\n\t\t\t\t\tlet added = false;\n\t\t\t\t\tfor (const n of mutation.addedNodes) if (n.nodeType === 1 && !n.classList.contains('ro-custom-scrollbar')) { queue(n); added = true; }\n\t\t\t\t\t// só texto ou remoção: nenhuma lista nova, mas as barras aplicadas acompanham o tamanho\n\t\t\t\t\tif (!added && applied.size) flushTimer ||= setTimeout(flush, 100);\n\t\t\t\t} else if (mutation.type === 'attributes') {\n\t\t\t\t\tif (mutation.attributeName === 'style') {\n\t\t\t\t\t\tconst oldVal = mutation.oldValue || '';\n\t\t\t\t\t\tconst wasHidden = oldVal.includes('display: none') || oldVal.includes('display:none');\n\t\t\t\t\t\tconst isHidden = target.style.display === 'none';\n\t\t\t\t\t\tif (wasHidden && !isHidden) queue(target);\n\t\t\t\t\t} else if (mutation.attributeName === 'class') {\n\t\t\t\t\t\tqueue(target);\n\t\t\t\t\t}\n\t\t\t\t}\n\t\t\t}\n\t\t});\n")

# #705: minimapa reescrevia as coordenadas a cada quadro, mesmo paradas.
edit('UI/Components/MiniMap/MiniMapCommon.js', '\t\t\tif (coordX) {\n\t\t\t\tcoordX.textContent = Math.floor(x);\n\t\t\t}\n\t\t\tif (coordY) {\n\t\t\t\tcoordY.textContent = Math.floor(y);\n\t\t\t}\n',
     '\t\t\t// #705: só quando o número muda (gravar o mesmo texto troca o nó e acorda os observadores, 60 vezes por segundo)\n\t\t\tconst vx = String(Math.floor(x)), vy = String(Math.floor(y));\n\t\t\tif (coordX && coordX.textContent !== vx) {\n\t\t\t\tcoordX.textContent = vx;\n\t\t\t}\n\t\t\tif (coordY && coordY.textContent !== vy) {\n\t\t\t\tcoordY.textContent = vy;\n\t\t\t}\n')

runtime('Network/NetworkManager.js')
edit('Network/NetworkManager.js', '\t\tcallback.call(this, success);',
     "\t\tClientRuntime.connection(success ? 'connected' : 'failed', isZone ? 'map' : 'account');\n\t\tcallback.call(this, success);")
edit('Network/NetworkManager.js', "\t\tconsole.warn('[Network] Disconnect from server');",
     "\t\tClientRuntime.connection('disconnected');\n\t\tconsole.warn('[Network] Disconnect from server');")
edit('Network/NetworkManager.js', 'function close() {\n', "function close() {\n\tClientRuntime.connection('disconnected');\n")

runtime('Controls/MapControl.js')
edit('Controls/MapControl.js', '\tconst entityOver = EntityManager.getOverEntity();',
     "\tif (action === 1) ClientRuntime.movement.clear('map-click');\n\tconst entityOver = EntityManager.getOverEntity();")

# Keep upstream action controls, replace only its independent movement timer.
runtime('UI/Components/MobileUI/MobileUI.js')
edit('UI/Components/MobileUI/MobileUI.js', "import Camera from 'Renderer/Camera.js';",
     "import Camera from 'Renderer/Camera.js';\nimport { attachJoystick } from 'Plugins/Ragnarok/PointerJoystick.mjs';")
p = rb / 'src/UI/Components/MobileUI/MobileUI.js'
s = p.read_text()
if '// RAGNAROK shared pointer movement' not in s:
    start = s.index('function setupJoystick() {')
    end = s.index('/**\n * Talk to NPC Button Function', start)
    s = s[:start] + '''// RAGNAROK shared pointer movement
let disposeJoystick = null;
let joystickScope = null;
function setupJoystick() {
    const root = MobileUI.getRoot();
    _joystickBase = root.querySelector('#joystickBase');
    _joystickThumb = root.querySelector('#joystickThumb');
}
function startJoystick() {
    stopJoystick();
    joystickScope = ClientRuntime.scope('engine:touch');
    disposeJoystick = attachJoystick(_joystickBase, _joystickThumb, joystickScope.api.movement);
}
function stopJoystick() {
    disposeJoystick?.(); disposeJoystick = null;
    joystickScope?.dispose(); joystickScope = null;
}

''' + s[end:]
    p.write_text(s)
edit('UI/Components/MobileUI/MobileUI.js', 'MobileUI.onAppend = function onAppend() {\n',
     'MobileUI.onAppend = function onAppend() {\n\tstartJoystick();\n')
edit('UI/Components/MobileUI/MobileUI.js', 'MobileUI.onRemove = function onRemove() {\n',
     'MobileUI.onRemove = function onRemove() {\n\tstopJoystick();\n')
print('installed client extension API and shared movement hooks')

# Character names shorter than four characters are refused by the char-server
# with the same generic code it uses for empty names, control characters and a
# leading '#', so the client can only say "Char creation denied". Say the actual
# rule before sending, since the server's answer cannot carry it.
#
# Length only. The permitted character set is server configuration
# (char_name_letters), and a mod may change it, so the client is not the place
# to assert it -- but char_name_min_length has been 4 since forever and is the
# client's own historical limit too.
edit('Engine/CharEngine.js', "function onCharCreationRequest(name, Str, Agi, Vit, Int, Dex, Luk, hair, color, job, sex) {\n\tlet pkt;",
     """function onCharCreationRequest(name, Str, Agi, Vit, Int, Dex, Luk, hair, color, job, sex) {
\tlet pkt;

\t// RAGNAROK: the server refuses these with a code that means only "denied".
\tif (String(name || '').trim().length < 4) {
\t\tUIManager.showMessageBox('Character names need at least 4 characters.', 'ok');
\t\treturn;
\t}""")

# /q1, /q2 and /q3 -- quickspell: upstream has them since the 2026-12 merge
# (Preferences.quickspell / quickspell2, MapControl and ProcessCommand), so the
# app's own (patches/client/QuickSpell.mjs) is no longer wired in.

# Phone windows keep their own geometry. Keep legacy desktop keys unchanged.
edit('Core/Preferences.js', 'const Storage = {',
     "import { geometryKey } from 'Plugins/Ragnarok/LayoutProfile.mjs';\n\nconst Storage = {")
edit('Core/Preferences.js', '\tstatic get(key, def, version) {\n',
     '\tstatic get(key, def, version) {\n\t\tkey = geometryKey(key, def);\n')

# The old first-touch detector can reveal the native HUD after a player opted
# out. Use the profile selected before login for app-hosted mobile-ui sessions.
edit('UI/Components/MobileUI/MobileUI.js', "import { attachJoystick } from 'Plugins/Ragnarok/PointerJoystick.mjs';",
     "import { attachJoystick } from 'Plugins/Ragnarok/PointerJoystick.mjs';\n"
     "import { phoneLayout, mobileModAvailable } from 'Plugins/Ragnarok/LayoutProfile.mjs';")
edit('UI/Components/MobileUI/MobileUI.js', '\tif (Session.isTouchDevice) {\n',
     '\tif (mobileModAvailable ? phoneLayout : Session.isTouchDevice) {\n')
edit('UI/Components/MobileUI/MobileUI.js', 'MobileUI.show = function show() {\n',
     'MobileUI.show = function show() {\n\tif (mobileModAvailable && !phoneLayout) return;\n')
edit('UI/Background.js', "const _container = document.createElement('div');",
     "const _container = document.createElement('div');\n_container.className = 'ro-background';")
edit('UI/Background.js', '\tstatic setImage(filename, callback) {\n',
     "\tstatic setImage(filename, callback) {\n\t\t_container.dataset.roTiled = String(Array.isArray(filename));\n")

# Phone Stats is opened separately from the menu. Desktop Equipment's extra
# embedded Stats host would otherwise cover the phone equipment controls.
edit('UI/Components/WinStats/WinStatsCommon.js', "import DB from 'DB/DBManager.js';",
     "import { phoneLayout } from 'Plugins/Ragnarok/LayoutProfile.mjs';\nimport DB from 'DB/DBManager.js';")
edit('UI/Components/WinStats/WinStatsCommon.js', '\tComponent.embed = function embed(anchorHost) {\n',
     '\tComponent.embed = function embed(anchorHost) {\n\t\tif (phoneLayout) return;\n')

# Phone CSS offsets native focus ordering above the HUD, without flattening all
# panels to the same layer or observing style mutations from a plugin.
edit('UI/GUIComponent.js', '\t\t\tcomp._host.style.zIndex = value;\n',
     "\t\t\tcomp._host.style.zIndex = value;\n\t\t\tcomp._host.style.setProperty('--ro-native-z', String(value));\n")

# Native data lookup for validated storage actions. The plugin API returns no
# mutable inventory/storage objects; the adapter alone uses this method.
edit('UI/Components/Storage/StorageCommon.js', '\tconst _list = [];\n',
     '\tconst _list = [];\n\tComponent.getItemByIndex = index => _list.find(item => item.index === index);\n')

# The app phone toolbar intentionally selects a shop item without requiring a
# preceding map touch to enable the upstream touch-device detector.
edit('UI/Components/NpcStore/NpcStore.js', "import DB from 'DB/DBManager.js';",
     "import { phoneLayout } from 'Plugins/Ragnarok/LayoutProfile.mjs';\nimport DB from 'DB/DBManager.js';")
edit('UI/Components/NpcStore/NpcStore.js', '&& !Session.isTouchDevice) {',
     '&& !Session.isTouchDevice && !phoneLayout) {')
edit('UI/Components/InputBox/InputBox.js', '\tthis.isPersistent = !!isPersistent;\n',
     "\tthis.isPersistent = !!isPersistent;\n\tconst entry = this.getRoot().querySelector('input');\n\tif (entry) entry.inputMode = ['number', 'price'].includes(type) ? 'numeric' : '';\n")

# The touch pickup action must wait for the same walk-end callback as map clicks.
edit('UI/Components/MobileUI/MobileUI.js', """function pickUpItem() {
	const player = Session.Entity;

	if (!player) {
		return;
	}

	const closestItem = EntityManager.getClosestEntity(player, Session.Entity.constructor.TYPE_ITEM);

	if (!closestItem) {
		return;
	}

	let dx = Math.abs(player.position[0] - closestItem.position[0]);
	let dy = Math.abs(player.position[1] - closestItem.position[1]);
	if (dx < 0) {
		dx = -dx;
	}
	if (dy < 0) {
		dy = -dy;
	}

	if ((dx < dy ? dy : dx) > 2) {
		const dest = [0, 0];

		if (checkFreeCell(Math.round(closestItem.position[0]), Math.round(closestItem.position[1]), 1, dest)) {
			let pkt;
			if (PACKETVER.value >= 20180307) {
				pkt = new PACKET.CZ.REQUEST_MOVE2();
			} else {
				pkt = new PACKET.CZ.REQUEST_MOVE();
			}
			pkt.dest = dest;
			Network.sendPacket(pkt);
		}
	}

	let pickUpPacket;

	if (PACKETVER.value >= 20180307) {
		pickUpPacket = new PACKET.CZ.ITEM_PICKUP2();
	} else {
		pickUpPacket = new PACKET.CZ.ITEM_PICKUP();
	}

	pickUpPacket.ITAID = closestItem.GID;

	Network.sendPacket(pickUpPacket);
}""",
     """function pickUpItem() {
	const player = Session.Entity;
	if (!player) return;
	const closestItem = EntityManager.getClosestEntity(player, Session.Entity.constructor.TYPE_ITEM);
	if (!closestItem) return;

	const pickup = PACKETVER.value >= 20180307 ? new PACKET.CZ.ITEM_PICKUP2() : new PACKET.CZ.ITEM_PICKUP();
	pickup.ITAID = closestItem.GID;
	Session.moveAction = null;
	const distance = Math.max(Math.abs(player.position[0] - closestItem.position[0]),
		Math.abs(player.position[1] - closestItem.position[1]));
	if (distance > 2) {
		const dest = [0, 0];
		if (checkFreeCell(Math.round(closestItem.position[0]), Math.round(closestItem.position[1]), 1, dest)) {
			// RAGNAROK: use the same deferred action as native map-item clicks.
			// The server rejects pickup while the approach walk is still pending.
			Session.moveAction = pickup;
			const move = PACKETVER.value >= 20180307 ? new PACKET.CZ.REQUEST_MOVE2() : new PACKET.CZ.REQUEST_MOVE();
			move.dest = dest;
			Network.sendPacket(move);
		}
		return;
	}
	Network.sendPacket(pickup);
}""")

# Joining a friend with your own game files (patches/client/JoinAssets.mjs,
# electron/join-assets.js): the client reads its assets from this player's
# machine, and what the host adds on top of the GRFs from the host.
edit('Core/Client.js', "import Thread from 'Core/Thread.js';",
     "import Thread from 'Core/Thread.js';\nimport { joinAssets } from 'Plugins/Ragnarok/JoinAssets.mjs';")
edit('Core/Client.js', "const remoteClient = Configs.get('remoteClient');",
     "const remoteClient = joinAssets(Configs.get('remoteClient'), Thread);")
edit('Core/FileManager.js', "\tstatic remoteClient = '';\n",
     "\tstatic remoteClient = '';\n"
     "\t// The host's added files (its join.json), read from the host while the\n"
     "\t// rest comes from remoteClient: this player's own game files.\n"
     "\tstatic overlayHost = '';\n"
     "\tstatic overlayFiles = null;\n"
     "\tstatic hostFor(filename) {\n"
     "\t\tconst key = String(filename).replace(/\\\\/g, '/').toLowerCase();\n"
     "\t\treturn FileManager.overlayFiles && FileManager.overlayFiles.has(key) ? FileManager.overlayHost : FileManager.remoteClient;\n"
     "\t}\n")
edit('Core/FileManager.js', "\t\t\turl = FileManager.remoteClient + url;",
     "\t\t\turl = FileManager.hostFor(filename) + url;")
edit('Core/FileManager.js', "\t\t_batchQueue.push({ filename: filename, callback: callback });",
     "\t\t// A batch goes to one server; the host's added files go one by one.\n"
     "\t\tif (FileManager.overlayFiles && FileManager.hostFor(filename) !== FileManager.remoteClient) {\n"
     "\t\t\tFileManager.getHTTP(filename, callback);\n"
     "\t\t\treturn;\n"
     "\t\t}\n\n"
     "\t\t_batchQueue.push({ filename: filename, callback: callback });")
edit('Core/ThreadEventHandler.js', "\t\t// Modify client host\n",
     "\t\t// The host's added files, when the rest are this player's own\n"
     "\t\tcase 'SET_OVERLAY_HOST':\n"
     "\t\t\tFileManager.overlayHost = msg.data.base;\n"
     "\t\t\tFileManager.overlayFiles = new Set(msg.data.files);\n"
     "\t\t\tbreak;\n\n"
     "\t\t// Modify client host\n")

# The walk search kept its cells in a 32x32 window: two cells 32 apart share a slot and the search gave up. A walk
# the server accepted (up to max_walk_path 32 with the wide view) then had no route here, and the player stood still
# on screen while the server walked, then jumped ahead (#1367). The window now holds every cell a 32-step walk can
# reach, and the search never leaves that area, so "no path" stays bounded. Check: scripts/test-pathfinding.mjs.
WALK = 'Utils/PathFinding.js'
edit(WALK, "const MAX_HEAP = 150;\nconst MAX_WALKPATH = 32;\n",
     "const MAX_WALKPATH = 32;\n"
     "const WINDOW = 128; // power of two, over 2 * MAX_WALKPATH + 1: no two reachable cells share a slot\n"
     "const MAX_HEAP = WINDOW * WINDOW + 8;\n")
walk = rb / 'src' / WALK
text = walk.read_text()
if 'MAX_WALKPATH * MAX_WALKPATH' in text:
    walk.write_text(text.replace('MAX_WALKPATH * MAX_WALKPATH', 'WINDOW * WINDOW'))
edit(WALK, "return (x + y * MAX_WALKPATH) &", "return (x + y * WINDOW) &")
edit(WALK, "function add_path(heap, x, y, dist, before, x1, y1) {\n",
     "function add_path(heap, x, y, dist, before, x1, y1) {\n"
     "\t// No longer reachable within the walk's steps: a step costs at most a diagonal, and at least the larger\n"
     "\t// axis distance is still to go\n"
     "\tif (dist + Math.max(Math.abs(x1 - x), Math.abs(y1 - y)) * MOVE_DIAGONAL_COST > MAX_WALKPATH * MOVE_DIAGONAL_COST) {\n"
     "\t\treturn 0;\n"
     "\t}\n")
edit(WALK, "\t// Clean variables (avoid garbage collection problem)\n",
     "\t// Farther than any walk\n"
     "\tif (Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) > MAX_WALKPATH) {\n"
     "\t\treturn 0;\n"
     "\t}\n\n"
     "\t// Clean variables (avoid garbage collection problem)\n")
edit(WALK, "\treturn finalLen + 1;\n", "\t// Longer than the server ever walks (and than the route arrays)\n\treturn finalLen > MAX_WALKPATH ? 0 : finalLen + 1;\n")
# The route itself: the server's own search first (patches/client/ServerPath.mjs), so the cells match the ones it walks.
# The search above stays for ranges and for what the server's 32x32 window cannot hold.
edit(WALK, "// World object\nconst GAT = {", "import { serverPath } from '../Plugins/Ragnarok/ServerPath.mjs';\n\n// World object\nconst GAT = {")
edit(WALK, "\t// Direct search\n\tconst result = searchLong(x0, y0, x1, y1, range, out);",
     "\t// The cells the map server walks (#1367)\n"
     "\tif (!range) {\n"
     "\t\tconst count = serverPath(GAT, TYPE.WALKABLE, x0, y0, x1, y1, out);\n"
     "\t\tif (count) {\n"
     "\t\t\treturn count;\n"
     "\t\t}\n"
     "\t}\n\n"
     "\t// Direct search\n\tconst result = searchLong(x0, y0, x1, y1, range, out);")
