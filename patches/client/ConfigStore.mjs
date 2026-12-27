// Configurações do client guardadas no PC do servidor (#275, #276). Desenho: ro-source/CONFIG-CLIENT-PROJECT.md.
//
// PRIMEIRO import do App/Online.js e sem nenhum import: precisa rodar antes de qualquer módulo ler o
// Core/Preferences.js. Ao carregar, aplica a recuperação pendente e limpa as sobras. Restaurar com o
// jogo rodando não adianta: ao recarregar, o pagehide faz cada janela aberta gravar a posição dela por cima.
//
// O launcher guarda os JSONs (ro-source/launcher/configs.py, porta 3340 do mesmo endereço do jogo).
// Sem launcher (ou por https, no link de amigos) tudo aqui vira "indisponível" em silêncio.

export const PORT = 3340;
const PENDING = 'RoConfigPendente';
const DEVICE = 'RoConfigAparelho';
const SAVE_EVERY = 60 * 1000;
const FEW_KEYS = 5;            // menos que isso antes de o jogo carregar = client novo

export const GROUPS = Object.freeze([
	['janelas', 'Janelas', 'posição e tamanho'],
	['atalhos', 'Atalhos e controles', 'teclas, macros e WASD'],
	['video', 'Vídeo, som e câmera', 'gráficos, volume e escala da interface'],
	['prefs', 'Preferências', 'filtros, abas, favoritos e opções das janelas'],
]);

// ------------------------------------------------------------------ regras

// Nunca vão para a cópia: login e modo desta máquina, cache, diagnóstico e o que mora no banco.
// `roAgent` liga o controle da página por um agente de testes: não pode viajar numa cópia.
const NEVER = new Set(['roAgent', 'undefined', 'WinLogin', 'CharSelectV4', 'IconesDebug', 'StoragePagesDebug', 'StoragePagesIndex',
	'StoragePages', '_BOOK_INFORMATION', 'MochilaWindow', 'ragnarok:plugin:mobile-ui:layout', 'ItemEditor.desenhos']);
const NEVER_LIKE = /^(RoConfig|ItemMarks_|InventarioArea_|ragnarok:phone:|ragnarok:plugin:autologin:)/;
/** Mods que saíram; o prefixo deles só é limpo se o mod não estiver ligado. */
const OLD_MODS = ['huntcraft', 'auto-hunt', 'auto-sell', 'auto-store', 'card-remover', 'dps-meter', 'storage-plus', 'item-collection-ui'];

export const kept = key => !NEVER.has(key) && !NEVER_LIKE.test(key);

// Hotkeys: o hub de atalhos (#565), teclas de todos os módulos e o keyCode aprendido do teclado.
const WHOLE = { atalhos: new Set(['ShortCutControls', '_MACRO_CMD', 'BotWindowKeys', 'StorageShortcut', 'Controls', 'QuickSpell', 'JoystickKeyboard', 'Hotkeys']),
	video: new Set(['Graphics', 'Audio', 'Map', 'Camera']),
	janelas: new Set(['NpcStore', 'Vending', 'HudButtonDock', 'WorldMap', 'MobileUI', 'Posicoes']) };
function wholeGroup(key) {
	for (const group of Object.keys(WHOLE)) if (WHOLE[group].has(key)) return group;
	if (/^ragnarok:plugin:wasd-movement:/.test(key)) return 'atalhos';
	if (/:window(%3A|:)|^StorageFilter_|:frames_pos|:position$/.test(key)) return 'janelas';
	if (/^ragnarok:plugin:ui-scale:/.test(key)) return 'video';
	return '';
}
const GEOMETRY = /^(x|y|w|h|hr|width|height|winW|winH|left|top|right|boardX|boardY|zIndex|show|reduce|pos|edge|magnet_.*)$/;
const fieldGroup = field => (GEOMETRY.test(field) ? 'janelas' : field === 'hotkey' || field === 'keys' ? 'atalhos' : 'prefs');

function asObject(text) {
	try { const v = JSON.parse(text); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; }
}
/** O valor final de uma chave quando só alguns grupos são recuperados (null = não mexe). */
export function merge(key, current, saved, groups) {
	if (!kept(key) || typeof saved !== 'string') return null;
	if (GROUPS.every(([id]) => groups.includes(id))) return saved;
	const whole = wholeGroup(key);
	if (whole) return groups.includes(whole) ? saved : null;
	const from = asObject(saved), to = current === null || current === undefined ? null : asObject(current);
	if (!from) return groups.includes('prefs') ? saved : null;
	const out = { ...to };
	let touched = false;
	for (const field of Object.keys(from)) {
		if (field === '_version' || !groups.includes(fieldGroup(field))) continue;
		out[field] = from[field];
		touched = true;
	}
	if (!touched) return null;
	if (out._version === undefined && from._version !== undefined) out._version = from._version;
	return JSON.stringify(out);
}

/** Tudo o que vale guardar. `live(key)` devolve a posição atual de uma janela aberta ({x, y}) ou null. */
export function snapshot(storage, live = () => null) {
	const out = {};
	const keys = [];
	for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
	for (const key of keys.sort()) {
		if (!kept(key)) continue;
		let value = storage.getItem(key);
		const at = live(key);
		if (at) {
			// As janelas só gravam a posição quando são fechadas ou no teleporte: usa a da tela.
			const data = asObject(value);
			if (data && typeof data.x === 'number' && typeof data.y === 'number' && (data.x !== at.x || data.y !== at.y))
				value = JSON.stringify({ ...data, x: at.x, y: at.y });
		}
		out[key] = value;
	}
	return out;
}

/** Aplica a recuperação pendente. Devolve quantas chaves mudou. */
export function applyPending(storage) {
	const text = storage.getItem(PENDING);
	if (text === null) return 0;
	storage.removeItem(PENDING);
	const pending = asObject(text);
	if (!pending?.keys || !Array.isArray(pending.groups)) return 0;
	let count = 0;
	for (const key of Object.keys(pending.keys)) {
		const value = merge(key, storage.getItem(key), pending.keys[key], pending.groups);
		if (value === null) continue;
		storage.setItem(key, value);
		count++;
	}
	// Posição das janelas (#589): cópia antiga, sem âncoras, traz só x/y. Esquece as âncoras de agora (as opções ficam) para
	// cada janela se prender de novo a partir da posição recuperada; senão as âncoras atuais passariam por cima dela.
	if (count && pending.groups.includes('janelas') && !Object.hasOwn(pending.keys, 'Posicoes')) {
		const pos = asObject(storage.getItem('Posicoes'));
		if (pos) { pos.geral = {}; pos.telas = {}; storage.setItem('Posicoes', JSON.stringify(pos)); }
	}
	return count;
}

/** #281: sobras que nada mais lê. */
export function clean(storage, plugins = {}) {
	for (const key of ['undefined', 'MochilaWindow', 'StoragePagesDebug']) storage.removeItem(key);
	const gone = OLD_MODS.filter(mod => !Object.hasOwn(plugins, mod)).map(mod => `ragnarok:plugin:${mod}:`);
	const keys = [];
	for (let i = 0; i < storage.length; i++) keys.push(storage.key(i));
	for (const key of keys) if (gone.some(prefix => key.startsWith(prefix))) storage.removeItem(key);
}

// ------------------------------------------------------------------ este client

const page = globalThis.location;
const store = (() => { try { return globalThis.localStorage || null; } catch { return null; } })();
let device = null, sent = '', timer = 0, position = () => null, leaving = false;

const isAddress = host => host === 'localhost' || /^[\d.]+$/.test(host) || /^\[[\da-f:]+\]$/i.test(host);
/** O serviço só existe em http e por IP (o launcher recusa o resto). */
const available = () => Boolean(page && store && page.protocol === 'http:' && isAddress(page.hostname));
const base = () => `http://${page.hostname}:${PORT}/v1`;
const newId = prefix => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

function defaultName() {
	const n = new URLSearchParams(page?.search || '').get('client');
	if (n) return `Client ${n}`;
	return /Electron/.test(globalThis.navigator?.userAgent || '') ? 'App com janela' : 'Navegador';
}
function saveDevice() { try { store.setItem(DEVICE, JSON.stringify(device)); } catch { /* cheio */ } }

function boot() {
	if (!store) return;
	let used = 0;
	for (let i = 0; i < store.length; i++) if (kept(store.key(i))) used++;
	device = asObject(store.getItem(DEVICE));
	// `from`: o launcher começa um client copiando o localStorage do app, com a identidade dele junto.
	if (!device?.id || device.from !== defaultName()) {
		device = { id: newId('auto'), from: defaultName(), name: defaultName(), fresh: used < FEW_KEYS };
		saveDevice();
	}
	if (applyPending(store)) { device.fresh = false; saveDevice(); }
	clean(store, globalThis.ROConfig?.plugins || {});
}
try { boot(); } catch (error) { console.warn('[ConfigStore]', error); }

async function call(path, body, timeout = 8000) {
	if (!available()) throw Error('As cópias de configurações só funcionam com o launcher aberto no PC do servidor.');
	let response;
	try {
		response = await fetch(base() + path, { method: body ? 'POST' : 'GET', cache: 'no-store', body: body ? JSON.stringify(body) : undefined,
			headers: body ? { 'content-type': 'application/json' } : undefined, signal: AbortSignal.timeout(timeout) });
	} catch {
		throw Error('O launcher não respondeu. Abra o launcher no PC do servidor (em outro PC, ligue "Aceitar outros PCs da rede" nele).');
	}
	const data = await response.json().catch(() => ({}));
	if (!response.ok) throw Error(data.erro || 'O launcher recusou o pedido.');
	return data;
}

const current = () => snapshot(store, position);
const screenSize = () => [globalThis.innerWidth || 0, globalThis.innerHeight || 0];
const autoBody = keys => ({ id: device.id, tipo: 'auto', nome: device.name, aparelho: device.name, tela: screenSize(), chaves: keys });

/** Cópia automática: manda só se algo mudou. O agente de testes não salva. */
async function autoSave() {
	if (!available() || !device || device.fresh || leaving || store.getItem('roAgent') === '1') return;
	const keys = current(), text = JSON.stringify(keys);
	if (text === sent) return;
	const { nome, ...body } = autoBody(keys);
	await call('/salvar', sent ? body : { ...body, nome });
	sent = text;
	device.savedAt = Date.now();
}

/** Chamado quando a página vai embora (App/Online.js), depois de as janelas gravarem a posição. */
export function flush() {
	if (!available() || !device || device.fresh || leaving || store.getItem('roAgent') === '1') return;
	const keys = current(), text = JSON.stringify(keys);
	if (text === sent) return;
	const { nome, ...rest } = autoBody(keys);
	const body = JSON.stringify(rest);
	// text/plain: um pedido simples, que o navegador ainda deixa sair ao fechar (limite de 64 KB).
	if (body.length < 60000 && navigator.sendBeacon?.(`${base()}/salvar`, new Blob([body], { type: 'text/plain' }))) { sent = text; return; }
	fetch(`${base()}/salvar`, { method: 'POST', body, headers: { 'content-type': 'text/plain' } }).catch(() => {});
}

export const ConfigStore = {
	GROUPS,
	available,
	device: () => ({ id: device?.id || '', name: device?.name || '', fresh: !!device?.fresh, savedAt: device?.savedAt || 0 }),
	screen: screenSize,
	/** Como achar a posição de uma janela aberta (ConfigSalvasWindow). */
	setPosition(fn) { position = fn; },
	list: async () => (await call('/lista')).copias,
	read: (id, version) => call(`/ler?id=${encodeURIComponent(id)}${version ? `&versao=${version}` : ''}`),
	/** Salva agora a cópia deste client, guardando a anterior no histórico. */
	async saveNow() {
		const keys = current();
		const answer = await call('/salvar', { ...autoBody(keys), manter: true });
		device.fresh = false;
		device.savedAt = Date.now();
		saveDevice();
		sent = JSON.stringify(keys);
		return answer.copia;
	},
	/** Cópia com nome: nova, ou por cima de `id`. */
	saveNamed: async (name, id) => (await call('/salvar', { id: id || newId('nome'), tipo: 'nome', nome: name, aparelho: device?.name, tela: screenSize(), chaves: current() })).copia,
	rename: (id, name) => call('/renomear', { id, nome: name }),
	remove: id => call('/apagar', { id }),
	async setName(name) {
		device.name = name;
		saveDevice();
		sent = '';
		await autoSave();
	},
	/** Client novo que escolheu começar do zero. */
	dismissFresh() {
		if (!device?.fresh) return;
		device.fresh = false;
		saveDevice();
	},
	/** Recupera os grupos escolhidos e recarrega o jogo. Antes, guarda como está agora. */
	async restore(id, version, groups) {
		const copy = await this.read(id, version);
		if (!device.fresh) await this.saveNow();
		store.setItem(PENDING, JSON.stringify({ groups, keys: copy.chaves }));
		leaving = true;
		globalThis.onbeforeunload = null;
		page.reload();
	},
};

globalThis.__roConfig = { flush };
if (store && available()) {
	timer = setTimeout(function loop() {
		autoSave().catch(() => {}).finally(() => { timer = setTimeout(loop, SAVE_EVERY); });
	}, SAVE_EVERY);
	timer.unref?.();
}
